/**
 * Turning questionnaire answers into the API's shape, and back again.
 *
 * The wire format is lossy on purpose: every chip a person picked plus anything
 * they typed is joined into ONE comma-separated string per question, because
 * that is what generate-brief consumes. Reading it back therefore means
 * guessing which pieces were chips — see `splitAnswer`.
 *
 * This lives apart from the component so the round-trip can be tested without a
 * DOM. It is the kind of parsing that fails silently: get it wrong and the PM
 * sees a form full of unselected chips, with the client's actual answer nowhere
 * on screen, and nothing anywhere reports an error.
 */

import type { SurveyQuestion, GenerateBriefAnswer } from "@/lib/api/pm"

/** Per-question answer. `selected` holds every preset chip toggled on
 *  (multi-select — any number at once). `custom` holds written-in answers,
 *  committed one pill at a time from the "Other…" box. `text` is the plain
 *  answer (no-options mode) or the uncommitted draft still sitting in the
 *  "Other…" box — it counts either way, so someone who types and submits
 *  without pressing Enter doesn't lose it. */
export interface Answer {
  selected: string[]
  custom: string[]
  text: string
}

export const emptyAnswer: Answer = { selected: [], custom: [], text: "" }

/** Answers and rejections, both keyed by array position — NOT by q.id. The
 *  backend doesn't guarantee `id` is unique across a cycle's questions, only
 *  that ORDER is stable. Keying by id let two questions sharing an id share one
 *  answer slot, which showed up as "picking a chip in one question also selects
 *  it in another". */
export interface QuestionnaireValue {
  answers: Record<number, Answer>
  rejected: Record<number, boolean>
}

export const emptyQuestionnaireValue: QuestionnaireValue = { answers: {}, rejected: {} }

export function isAnswered(a: Answer | undefined) {
  if (!a) return false
  return a.selected.length > 0 || a.custom.length > 0 || a.text.trim().length > 0
}

/** Rejected questions leave the numerator AND the denominator — they don't
 *  need answering, so they must not make the form look incomplete forever. */
export function answeredCount(questions: SurveyQuestion[], v: QuestionnaireValue) {
  return questions.reduce(
    (n, _q, i) => n + (!v.rejected[i] && isAnswered(v.answers[i]) ? 1 : 0),
    0,
  )
}

export function requiredCount(questions: SurveyQuestion[], v: QuestionnaireValue) {
  return questions.reduce((n, _q, i) => n + (v.rejected[i] ? 0 : 1), 0)
}

/** `required > 0` also blocks the everything-rejected case, which would
 *  otherwise generate a brief from an empty answer set. */
export function isComplete(questions: SurveyQuestion[], v: QuestionnaireValue) {
  const required = requiredCount(questions, v)
  return required > 0 && answeredCount(questions, v) === required
}

/** Merge what the person typed (custom pills + the unsent draft) into the
 *  ticked chips. Typed text that exactly matches a chip counts as that chip
 *  being ticked; an exact repeat is dropped. The "Other…" box blocks these on
 *  Enter, but an edited pill or a draft submitted without Enter skips that
 *  check. Returns chips first, then custom text — splitAnswer relies on that
 *  order. */
function answerParts(a: Answer, options: string[]): string[] {
  const selected = [...a.selected]
  const custom: string[] = []
  for (const raw of [...a.custom, a.text]) {
    const typed = raw.trim()
    if (!typed) continue
    if (options.includes(typed)) {
      if (!selected.includes(typed)) selected.push(typed)
    } else if (!custom.includes(typed)) {
      custom.push(typed)
    }
  }
  return [...selected, ...custom]
}

/** One entry per ANSWERED question — unanswered and rejected ones are omitted
 *  (there is no server-side required-count check). Multi-select chips + every
 *  custom pill are joined into a single comma-separated string per the API
 *  contract. */
export function buildAnswersPayload(
  questions: SurveyQuestion[],
  v: QuestionnaireValue,
): GenerateBriefAnswer[] {
  return questions.reduce<GenerateBriefAnswer[]>((acc, q, i) => {
    const a = v.answers[i]
    if (!a || v.rejected[i]) return acc
    const parts = answerParts(a, q.options ?? [])
    if (parts.length === 0) return acc
    acc.push({ question_id: q.id, answer: parts.join(", ") })
    return acc
  }, [])
}

/** Undo the join above, so a stored answer lights its chips back up instead of
 *  arriving as one anonymous string.
 *
 *  Matching walks the raw answer rather than splitting on ", " first, because an
 *  option may itself contain a comma ("Investors, analysts and lenders") and a
 *  naive split would shred it into two pieces that match nothing. Options are
 *  tried longest-first so one that merely starts with another can't be stolen
 *  by the shorter one.
 *
 *  Whatever matches no option was written in by hand, so it comes back as a
 *  custom pill — never as `text`, which the read-only view doesn't render. */
export function splitAnswer(answer: string, options: string[]): Answer {
  const byLongest = [...options].sort((a, b) => b.length - a.length)
  const selected: string[] = []
  const custom: string[] = []
  let rest = answer.trim()

  while (rest.length > 0) {
    const option = byLongest.find((o) => rest === o || rest.startsWith(o + ", "))
    if (option) {
      selected.push(option)
      rest = rest.slice(option.length).replace(/^,\s*/, "")
      continue
    }
    // Nothing matched. buildAnswersPayload puts every chip before the custom
    // pills, so everything left is the person's own wording. Keep it as ONE
    // pill: splitting on ", " would shred a sentence like "partner, buy, or
    // invest" into fragments. Two separate custom pills come back merged —
    // the wire format can't tell them apart from one pill with a comma.
    custom.push(rest)
    break
  }

  return { selected, custom, text: "" }
}

/** Rebuild form state from a submitted answer set, so the reader sees what was
 *  actually chosen rather than an empty form. */
export function valueFromAnswers(
  questions: SurveyQuestion[],
  answers: GenerateBriefAnswer[],
): QuestionnaireValue {
  const byId = new Map(answers.map((a) => [a.question_id, a.answer]))
  const out: Record<number, Answer> = {}
  const rejected: Record<number, boolean> = {}
  questions.forEach((q, i) => {
    const answer = byId.get(q.id)
    if (!answer) {
      // buildAnswersPayload omits rejected questions entirely, so a submitted
      // set with nothing for this question means it was skipped on purpose.
      // Without this it would read as merely unanswered, and the reason the
      // count stops short of the total would be invisible.
      rejected[i] = true
      return
    }
    const options = q.options ?? []
    // A free-text question has nothing to match against, so it stays as typed.
    out[i] = options.length
      ? splitAnswer(answer, options)
      : { selected: [], custom: [], text: answer }
  })
  return { answers: out, rejected }
}

/** Keep an answer valid after its question's choices were edited.
 *
 *  A picked choice that was renamed or removed no longer matches any chip, so
 *  it would vanish from the screen while still being sent. It becomes the
 *  answerer's own pill instead — nothing they picked is lost or hidden.
 *
 *  When the question becomes free-text (no choices left), everything picked
 *  or typed is joined into the one text box, the way it would be sent. */
export function answerAfterOptionsChange(a: Answer, options: string[] | null): Answer {
  const parts = [...a.selected, ...a.custom]

  if (!options || options.length === 0) {
    const draft = a.text.trim()
    if (draft) parts.push(draft)
    return { selected: [], custom: [], text: parts.join(", ") }
  }

  const selected: string[] = []
  const custom: string[] = []
  for (const value of a.selected) {
    if (options.includes(value)) selected.push(value)
    else custom.push(value)
  }
  for (const value of a.custom) {
    if (!custom.includes(value)) custom.push(value)
  }
  return { selected, custom, text: a.text }
}

/** Trim each choice and drop blanks and repeats. Null when none are left,
 *  which makes the question free-text. Same rule as the server's. */
export function cleanChoices(options: string[]): string[] | null {
  const cleaned: string[] = []
  for (const option of options) {
    const text = option.trim()
    if (text && !cleaned.includes(text)) cleaned.push(text)
  }
  return cleaned.length > 0 ? cleaned : null
}

/** One question being edited: the draft wording, choices, and whatever is
 *  still typed in its "+ Add choice" box. Nothing is saved until Save. */
export interface QuestionDraft {
  /** Only when the topic is edited in its own box; `text` is then the rest. */
  topic?: string
  text: string
  options: string[]
  newOption: string
}

/** Open drafts, by question id. */
export type QuestionDrafts = Record<string, QuestionDraft>

/** The draft as it would be saved: wording trimmed, choices cleaned, and a
 *  choice still sitting in the "+ Add choice" box counted, so it isn't lost. */
export function finishDraft(draft: QuestionDraft): { text: string; options: string[] | null } {
  const pending = draft.newOption.trim()
  const options = pending ? [...draft.options, pending] : draft.options
  return { text: draft.text.trim(), options: cleanChoices(options) }
}
