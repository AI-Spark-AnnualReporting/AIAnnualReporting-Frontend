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

interface Size { width: number; height: number }

/** Where the page sits in the stage: its top-left corner and its width, in pixels. */
export interface PagePlace { x: number; y: number; width: number }

const EDGE = 14

/** The whole page, centred, clear of the bar along the bottom. */
export function wholePage(stage: Size, page: Size, bar: number): PagePlace {
  const roomHigh = Math.max(40, stage.height - bar - EDGE)
  const width = Math.max(40, Math.min(stage.width - 2 * EDGE, (roomHigh - EDGE) * (page.width / page.height)))
  const height = width * (page.height / page.width)
  return { x: (stage.width - width) / 2, y: Math.max(EDGE, (roomHigh + EDGE - height) / 2), width }
}

/**
 * The page brought close to the regions that matter. A tall region may run out of
 * the bottom (it starts at its top, where labels are), so it is still seen close.
 * Never past the picture's own size, and never leaving empty space beside the page.
 */
export function closeUp(stage: Size, page: Size, boxes: Box[], bar: number): PagePlace {
  const ratio = page.height / page.width
  const left = Math.min(...boxes.map((box) => box[0]))
  const top = Math.min(...boxes.map((box) => box[1]))
  const right = Math.max(...boxes.map((box) => box[2]))
  const bottom = Math.max(...boxes.map((box) => box[3]))
  const roomHigh = Math.max(40, stage.height - bar)
  const byWidth = stage.width / (right - left + 0.06)
  const byHeight = (roomHigh * 1.9) / ((bottom - top + 0.06) * ratio)
  const width = Math.max(wholePage(stage, page, bar).width, Math.min(byWidth, byHeight, page.width))
  const height = width * ratio
  const tall = (bottom - top + 0.06) * height > roomHigh
  const wantedX = stage.width / 2 - ((left + right) / 2) * width
  const wantedY = tall ? EDGE * 2 - top * height : roomHigh / 2 - ((top + bottom) / 2) * height
  return { x: within(wantedX, stage.width, width), y: within(wantedY, stage.height, height), width }
}

/** Keep the page covering the stage; centre it when it is smaller. */
function within(wanted: number, room: number, size: number): number {
  if (size <= room) return (room - size) / 2
  return Math.min(0, Math.max(room - size, wanted))
}
