/**
 * Pure helpers for answering in the design team's chat. No React here, so it is
 * easy to test. Only the brand guideline's questions use it now; the same reply
 * can later be about anything on the board.
 * Plan: Centriton/.claude/plans/design/answer-in-chat.md
 */

export type AnswerKind = "text" | "option" | "decide" | "colour"

export interface QuestionAnswer {
  text: string
  kind: AnswerKind
  answered_at: string
}

export interface OpenQuestion {
  key: string
  item: string
  question: string
  /** Answers the book itself gives. Missing on books read before they were asked for. */
  options?: string[]
  sheets?: number[]
  answer?: QuestionAnswer | null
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
