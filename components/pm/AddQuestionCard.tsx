"use client"

import { useId, useState } from "react"
import { Loader2, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cleanChoices } from "@/lib/questionnaireAnswers"
import { TOPIC_PLACEHOLDER } from "@/lib/questionText"

/** A question the PM has added but not saved yet (Spark's footer Save). */
export interface PendingQuestion {
  /** Only for React keys and Remove: the server gives the real id on Save. */
  key: string
  text: string
  options: string[] | null
}

type AnswerType = "written" | "choices"

/** What the card hands to the page when the person clicks Add. */
export interface NewQuestionInput {
  /** The topic tag, "" when the card has no Topic field or it was left empty. */
  topic: string
  text: string
  /** The cleaned choices, or null for a written answer. */
  options: string[] | null
}

/** The card's words. The client reads "you"; the team reads about the client. */
const WORDS = {
  team: {
    howAnswered: "How will the client answer?",
    written: "In their own words",
    preview: "The client will see",
  },
  client: {
    howAnswered: "How do you want to answer?",
    written: "In your own words",
    preview: "Your answer box will look like this",
  },
}

interface AddQuestionCardProps {
  /** Who is adding the question: our team (default), or the client on their link. */
  reader?: "team" | "client"
  /** Called with the cleaned question. Return false to keep the card open
   *  (the save failed); anything else closes and clears it. */
  onAdd: (question: NewQuestionInput) => boolean | void | Promise<boolean | void>
  /** The line under the buttons: says when the question is saved. */
  saveHint: string
  /** The number the new question will show, e.g. 14. Left out: no badge. */
  nextNumber?: number
  /** True while a save is running. */
  busy?: boolean
  /** The closed card's title and line under it. */
  title?: string
  description?: string
  /** Department questions: a Topic field above the question (becomes its tag). */
  withTopic?: boolean
  /** Questionnaires: "How will the client answer?" and the choices. Off for
   *  department questions, which are always answered in writing. */
  withChoices?: boolean
  questionPlaceholder?: string
  /** When set, Add first shows this warning inside the card with
   *  "Yes, add it" / "Back", for an add that has side effects. */
  confirmMessage?: string
}

/**
 * "Add your own question": a button card that opens into a full card with
 * the question, how it is answered (own words or choices), and the choices.
 * Used everywhere a question can be added (Spark/PM kickoff, the client's
 * link, the department Lead) so they all look and behave the same. Replaces
 * the old dashed boxes, whose faded buttons read as switched off.
 *
 * The Add button is never disabled for an empty question: it shows a
 * message instead, so the button never looks broken.
 */
export function AddQuestionCard({
  reader = "team",
  onAdd,
  saveHint,
  nextNumber,
  busy = false,
  title = "Add your own question",
  description = "It goes to the client with the rest. You choose whether they type an answer or pick from choices.",
  withTopic = false,
  withChoices = true,
  questionPlaceholder = "e.g. Which three achievements should lead this year's report?",
  confirmMessage,
}: AddQuestionCardProps) {
  const words = WORDS[reader]
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState("")
  const [text, setText] = useState("")
  const [answerType, setAnswerType] = useState<AnswerType>("written")
  const [choices, setChoices] = useState<string[]>(["", ""])
  const [triedEmpty, setTriedEmpty] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // Unique per card, so two cards on one page never share a label's target.
  const fieldId = useId()
  const topicId = `${fieldId}-topic`
  const textId = `${fieldId}-text`

  /** Close the card and forget what was typed. */
  const reset = () => {
    setOpen(false)
    setTopic("")
    setText("")
    setAnswerType("written")
    setChoices(["", ""])
    setTriedEmpty(false)
    setConfirming(false)
  }

  /** Change one choice's text. */
  const changeChoice = (index: number, value: string) => {
    const next = [...choices]
    next[index] = value
    setChoices(next)
  }

  /** Remove one choice row, keeping at least one empty row on screen. */
  const removeChoice = (index: number) => {
    const next = choices.filter((_, k) => k !== index)
    setChoices(next.length > 0 ? next : [""])
  }

  /** Hand the question to the page. Closes the card unless the page says the save failed. */
  const save = async () => {
    // "Pick from choices" with no choice typed becomes a written answer.
    const options = withChoices && answerType === "choices" ? cleanChoices(choices) : null
    const result = await onAdd({ topic: topic.trim(), text: text.trim(), options })
    if (result === false) {
      setConfirming(false)
      return
    }
    reset()
  }

  /** The Add button: say why it can't add yet, ask first if needed, else save. */
  const submit = async () => {
    if (!text.trim()) {
      setTriedEmpty(true)
      return
    }
    if (confirmMessage && !confirming) {
      setConfirming(true)
      return
    }
    await save()
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3.5 rounded-2xl border-[1.5px] border-indigo-200 bg-card px-5 py-4 text-left shadow-sm transition-colors hover:border-indigo-400 hover:bg-indigo-50/40"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
          <Plus className="h-[18px] w-[18px]" />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-base font-bold text-indigo-700">{title}</span>
          <span className="text-sm text-muted-foreground">{description}</span>
        </span>
      </button>
    )
  }

  const showEmptyError = triedEmpty && !text.trim()
  const fieldClass =
    "rounded-lg border border-input bg-background px-3.5 text-[15px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"

  return (
    <div className="flex flex-col gap-5 rounded-2xl border-[1.5px] border-indigo-400 bg-card p-5 shadow-md shadow-indigo-100">
      <div className="flex items-center gap-3">
        {nextNumber !== undefined && (
          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
            {nextNumber}
          </span>
        )}
        <p className="flex-1 text-base font-bold text-foreground">New question</p>
        <button
          type="button"
          onClick={reset}
          disabled={busy}
          aria-label="Close without adding"
          className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>

      {withTopic && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={topicId} className="text-sm font-semibold text-foreground">
            Topic <span className="font-normal text-muted-foreground">(optional, shown as its tag)</span>
          </label>
          <input
            id={topicId}
            type="text"
            autoFocus
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value)
              setConfirming(false)
            }}
            placeholder={TOPIC_PLACEHOLDER}
            className={`h-11 ${fieldClass}`}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-semibold text-foreground">
          Question
        </label>
        {withTopic ? (
          // Department questions run longer, so they get a few lines.
          <textarea
            id={textId}
            rows={3}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setConfirming(false)
            }}
            placeholder={questionPlaceholder}
            className={`resize-y py-2.5 ${fieldClass}`}
          />
        ) : (
          <input
            id={textId}
            type="text"
            autoFocus
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setConfirming(false)
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                submit()
              }
            }}
            placeholder={questionPlaceholder}
            className={`h-11 ${fieldClass}`}
          />
        )}
        {showEmptyError && (
          <p className="text-sm font-medium text-destructive">Type the question first.</p>
        )}
      </div>

      {withChoices && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">{words.howAnswered}</p>
          <div className="flex flex-wrap gap-2.5">
            <AnswerTypeButton
              label={words.written}
              selected={answerType === "written"}
              onClick={() => setAnswerType("written")}
            />
            <AnswerTypeButton
              label="Pick from choices"
              selected={answerType === "choices"}
              onClick={() => setAnswerType("choices")}
            />
          </div>
        </div>
      )}

      {withChoices && answerType === "written" && (
        <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/40 p-3.5">
          <p className="text-xs font-semibold text-muted-foreground">{words.preview}</p>
          <div className="h-14 rounded-md border border-input bg-background px-3 py-2.5 text-sm text-muted-foreground">
            Type your answer…
          </div>
        </div>
      )}

      {withChoices && answerType === "choices" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">Choices</p>
          {choices.map((choice, index) => (
            <div key={index} className="flex items-center gap-2.5">
              <span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-muted-foreground/40" />
              <input
                type="text"
                value={choice}
                onChange={(e) => changeChoice(index, e.target.value)}
                placeholder={`Choice ${index + 1}`}
                aria-label={`Choice ${index + 1}`}
                className={`h-11 flex-1 ${fieldClass}`}
              />
              <button
                type="button"
                onClick={() => removeChoice(index)}
                aria-label={`Remove choice ${index + 1}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setChoices([...choices, ""])}
            className="ml-5 inline-flex min-h-10 items-center gap-1.5 self-start rounded-lg px-3 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50"
          >
            <Plus className="h-4 w-4" /> Add another choice
          </button>
        </div>
      )}

      {confirming && confirmMessage ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5">
          <p className="min-w-[12rem] flex-1 text-sm text-amber-900">{confirmMessage}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirming(false)}
            disabled={busy}
            className="h-11 bg-white"
          >
            Back
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={busy}
            className="h-11 bg-indigo-600 px-5 font-bold text-white hover:bg-indigo-700"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Adding…" : "Yes, add it"}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <p className="min-w-[12rem] flex-1 text-xs text-muted-foreground">{saveHint}</p>
          <Button type="button" variant="outline" onClick={reset} disabled={busy} className="h-11">
            Cancel
          </Button>
          <Button
            type="button"
            onClick={submit}
            disabled={busy}
            className="h-11 bg-indigo-600 px-5 font-bold text-white hover:bg-indigo-700"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add question
          </Button>
        </div>
      )}
    </div>
  )
}

interface AnswerTypeButtonProps {
  label: string
  selected: boolean
  onClick: () => void
}

/** One of the two "How will the client answer?" options, drawn as a radio. */
function AnswerTypeButton({ label, selected, onClick }: AnswerTypeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={
        selected
          ? "flex min-h-12 min-w-[14rem] flex-1 items-center gap-2.5 rounded-lg border-[1.5px] border-indigo-500 bg-indigo-50 px-3.5 py-2.5 text-left text-sm font-semibold text-indigo-800"
          : "flex min-h-12 min-w-[14rem] flex-1 items-center gap-2.5 rounded-lg border border-input bg-background px-3.5 py-2.5 text-left text-sm font-semibold text-foreground transition-colors hover:border-indigo-300"
      }
    >
      <span
        className={
          selected
            ? "h-4 w-4 shrink-0 rounded-full border-[5px] border-indigo-600 bg-white"
            : "h-4 w-4 shrink-0 rounded-full border-[1.5px] border-muted-foreground/50"
        }
      />
      {label}
    </button>
  )
}

interface PendingQuestionCardProps {
  number: number
  question: PendingQuestion
  onRemove: (key: string) => void
}

/**
 * A question Spark has added but not saved. Looks like a question card,
 * marked "New · not saved yet", with Remove instead of Edit/Delete/Reject.
 */
export function PendingQuestionCard({ number, question, onRemove }: PendingQuestionCardProps) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3.5">
        <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
          {number}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="self-start rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
            New · not saved yet
          </span>
          <p className="font-semibold leading-snug text-foreground">{question.text}</p>
          <p className="text-xs text-muted-foreground">
            {question.options
              ? `Client picks from ${question.options.length} ${question.options.length === 1 ? "choice" : "choices"}`
              : "Client answers in their own words"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRemove(question.key)}
          title="Remove this new question"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
        >
          <X className="h-3 w-3" /> Remove
        </button>
      </div>
      {question.options && (
        <div className="ml-10 flex flex-col gap-2">
          {question.options.map((option) => (
            <div key={option} className="flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm">
              <span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-muted-foreground/40" />
              {option}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
