/**
 * Pure helpers for answering in the design team's chat. No React here, so it is
 * easy to test. A reply is about one of the brand guideline's questions, or about
 * which font does which job.
 * Plans: Centriton/.claude/plans/design/answer-in-chat.md and fonts-in-chat.md
 */

export type AnswerKind = "text" | "option" | "decide" | "colour" | "font"

/** The jobs a font is chosen for. */
export type FontRole = "headings" | "body"

export interface QuestionAnswer {
  text: string
  kind: AnswerKind
  answered_at: string
  /** The chosen font, when one was picked from its card. */
  family?: string | null
  /** What A, B… stood for on screen when this was written. */
  letters?: LetterMeaning[]
}

export interface LetterMeaning {
  letter: string
  /** The colour's key in the guideline. */
  key: string
  name: string
  role: string
  /** Its shade on the page, when the book gives no code. */
  looks_like: string
}

// "A" is also a word. These follow it when it means the swatch: "A is fine", "A and C".
const AFTER_LETTER_A = /^(is|and|or|not|for|looks|should|with|because|but|please|if|then|as|on|in|at)$/

/** The letters an answer really mentions ("use B", "b or C"), with what they meant. */
export function lettersMentioned(answer: Pick<QuestionAnswer, "text" | "letters">): LetterMeaning[] {
  return (answer.letters ?? []).filter(({ letter }) => {
    const found = new RegExp(`(?<![\\p{L}\\p{N}'’])(?:${letter}|${letter === "A" ? letter : letter.toLowerCase()})(?![\\p{L}\\p{N}'’])`, "gu")
    return [...answer.text.matchAll(found)].some((match) => {
      if (letter !== "A") return true
      const next = /^\s+(\p{Ll}+)/u.exec(answer.text.slice(match.index + 1))?.[1]
      return next === undefined || AFTER_LETTER_A.test(next)
    })
  })
}

/** "Darker of the two swatches with this label": what a letter meant, in a few words. */
export function meaningWords(meaning: LetterMeaning): string {
  const role = meaning.role.split(/[;.]/)[0].trim()
  return role || [meaning.name, meaning.looks_like].filter(Boolean).join(", ")
}

export interface OpenQuestion {
  key: string
  item: string
  question: string
  /** Answers the book itself gives. Missing on books read before they were asked for. */
  options?: string[]
  sheets?: number[]
  answer?: QuestionAnswer | null
  /** Set when this asks which font does a job, not one of the guideline's questions. */
  role?: FontRole
}

export const YOU_DECIDE = "You decide"
export const MAX_ANSWER_CHARS = 2000

export function unanswered<T extends { answer?: QuestionAnswer | null }>(questions: T[] | undefined): T[] {
  return (questions ?? []).filter((question) => !question.answer)
}

/** The answered questions as the chat shows them, oldest first. */
export function answeredInOrder<T extends { answer?: QuestionAnswer | null }>(questions: T[] | undefined): (T & { answer: QuestionAnswer })[] {
  return (questions ?? [])
    .filter((question): question is T & { answer: QuestionAnswer } => Boolean(question.answer))
    .sort((a, b) => a.answer.answered_at.localeCompare(b.answer.answered_at))
}

/** The book's own answers worth a button: short, not empty, no repeats, four at most. */
export function quickOptions(options: unknown): string[] {
  const found: string[] = []
  for (const option of Array.isArray(options) ? options : []) {
    const text = typeof option === "string" ? option.trim() : typeof option === "number" ? String(option) : ""
    if (text && text.length <= 60 && !found.includes(text)) found.push(text)
  }
  return found.slice(0, 4)
}

const nameKey = (name: string | undefined) => (name ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

/** The guideline's colours a question is about, by name; none when it isn't about a colour. */
export function coloursAskedAbout<T extends { name?: string }>(item: string | undefined, colours: T[] | undefined): T[] {
  const asked = nameKey(item)
  if (asked.length < 3) return []
  const all = colours ?? []
  const exact = all.filter((colour) => nameKey(colour.name) === asked)
  const near = all.filter((colour) => {
    const name = nameKey(colour.name)
    return name.length >= 3 && (name.includes(asked) || asked.includes(name))
  })
  return (exact.length > 0 ? exact : near).slice(0, 3)
}

/** Text that changes on every keystroke, kept outside React state so only what shows it re-renders. */
export interface LiveText {
  get: () => string
  set: (text: string) => void
  subscribe: (listener: () => void) => () => void
}

export function createLiveText(): LiveText {
  let text = ""
  const listeners = new Set<() => void>()
  return {
    get: () => text,
    set: (next) => {
      if (next === text) return
      text = next
      listeners.forEach((listener) => listener())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

/** A region of a page as fractions of it: left, top, right, bottom. */
export type Box = [number, number, number, number]

/** A box from the guideline, or null when it isn't a usable region. */
export function usableBox(box: unknown): Box | null {
  if (!Array.isArray(box) || box.length !== 4 || !box.every((n) => typeof n === "number" && Number.isFinite(n))) return null
  const [left, top, right, bottom] = box.map((n: number) => Math.min(1, Math.max(0, n)))
  return right - left > 0.005 && bottom - top > 0.005 ? [left, top, right, bottom] : null
}

/**
 * The colour most of a region is, from its pixels (r, g, b, a, r, g, …). The most
 * common one, not the average, so a logo printed on a swatch doesn't tint it. Null
 * when no colour stands out: a gradient or a photo has no one colour.
 */
export function mainColour(pixels: ArrayLike<number>): string | null {
  const counts = new Map<number, number>()
  let best = -1
  let most = 0
  let seen = 0
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 250) continue
    seen += 1
    const colour = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]
    const count = (counts.get(colour) ?? 0) + 1
    counts.set(colour, count)
    if (count > most) { most = count; best = colour }
  }
  return best < 0 || most < seen * 0.2 ? null : `#${best.toString(16).padStart(6, "0").toUpperCase()}`
}

/** A letter's size on the page, with a little air, in pixels. */
const LETTER_ROOM = 28

/**
 * Where to put each region's letter (its middle, in pixels) so that no two overlap.
 * Normally near the bottom of its region. When regions lie inside each other that
 * would pile the letters up, so then each sits on its own region's top line, moved
 * along until it is clear of the others.
 */
export function letterSpots(regions: Box[], width: number, height: number): { x: number; y: number }[] {
  const clear = (spots: { x: number; y: number }[], spot: { x: number; y: number }) =>
    spots.every((other) => Math.abs(other.x - spot.x) >= LETTER_ROOM || Math.abs(other.y - spot.y) >= LETTER_ROOM)
  const low = regions.map(([left, , right, bottom]) => ({ x: ((left + right) / 2) * width, y: Math.max(14, bottom * height - 20) }))
  if (low.every((spot, index) => clear(low.slice(0, index), spot))) return low
  const placed: { x: number; y: number }[] = []
  for (const [left, top, right] of regions) {
    const spot = { x: Math.min(left * width + 16, ((left + right) / 2) * width), y: Math.max(14, top * height) }
    while (!clear(placed, spot) && spot.x + LETTER_ROOM / 2 < right * width) spot.x += 4
    placed.push(spot)
  }
  return placed
}

export type FontQuestion = OpenQuestion & { role: FontRole }

/** The two font questions, with the answers saved for this report. */
export function fontQuestions(choice: Partial<Record<FontRole, QuestionAnswer | null>> | undefined): FontQuestion[] {
  return [
    // A colon never appears in the guideline's own keys, so these can't clash with them.
    { key: "font:headings", role: "headings", item: "Headings", question: "Which font is for headings?", answer: choice?.headings ?? null },
    { key: "font:body", role: "body", item: "Body text", question: "Which font is for body text?", answer: choice?.body ?? null },
  ]
}

export function isFontQuestion(question: OpenQuestion): question is FontQuestion {
  return question.role !== undefined
}
