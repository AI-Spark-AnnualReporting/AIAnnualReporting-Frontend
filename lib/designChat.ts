/**
 * Pure helpers for the chat with Design Buddy (and later the design team). No React
 * here, so it is easy to test.
 * Plans: Centriton/.claude/plans/design/saved-chat.md and design-buddy-welcome.md
 */

import type { KitRowKey, MessageAbout, SavedChatMessage } from "@/lib/api/customDesign"

/** The server refuses longer messages; the box stops at the same length. */
export const MAX_MESSAGE_CHARS = 4000

/** A message on its way, or one that didn't get through. Kept in the browser until it is saved. */
export interface UnsentMessage {
  client_id: string
  text: string
  /** When it was written (ISO), so it sits in the right place in the chat. */
  written_at: string
  state: "sending" | "failed"
  problem?: string
  /** The open question it replies to. */
  about?: MessageAbout
}

/** One message as the chat shows it: a saved row (with Buddy's fields), or one still on its way. */
export interface ChatMessage extends Omit<SavedChatMessage, "id" | "created_at" | "client_id"> {
  client_id: string | null
  /** The saved row's id; null until saved. */
  id: number | null
  at: string
  state: "saved" | "sending" | "failed"
  problem?: string
}

/** The text as it will be saved: no spaces at either end, or null when nothing is left. */
export function cleanMessage(text: string): string | null {
  const clean = text.replace(/\u0000/g, "").trim()
  return clean ? clean : null
}

/** An id for a new message, made in the browser so sending it again never saves it twice. */
export function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const random = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0")
  return `${random()}${random()}-${random()}-4${random().slice(1)}-${random()}-${random()}${random()}${random()}`
}

/**
 * The chat in order: the saved messages, then the ones still on their way or
 * failed. One that has been saved meanwhile shows once, as saved.
 */
export function chatInOrder(saved: SavedChatMessage[], unsent: UnsentMessage[]): ChatMessage[] {
  const savedIds = new Set(saved.map((message) => message.client_id).filter(Boolean))
  const shown: ChatMessage[] = saved.map(({ id, created_at: createdAt, client_id: clientId, ...rest }) => ({
    ...rest, id, client_id: clientId, at: createdAt, state: "saved",
  }))
  for (const message of unsent) {
    if (savedIds.has(message.client_id)) continue
    shown.push({
      client_id: message.client_id,
      id: null,
      actor: "user",
      text: message.text,
      at: message.written_at,
      state: message.state,
      problem: message.problem,
      about: message.about,
      expects_reply: true,
    })
  }
  return shown
}

/** The history with this row added, or put in place of its older copy; kept in id order. */
export function withRow(saved: SavedChatMessage[] | undefined, row: SavedChatMessage): SavedChatMessage[] {
  const all = saved ?? []
  const at = all.findIndex((old) => old.id === row.id)
  if (at >= 0) {
    const next = [...all]
    next[at] = row
    return next
  }
  const next = [...all, row]
  if (all.length > 0 && all[all.length - 1].id > row.id) next.sort((a, b) => a.id - b.id)
  return next
}

/** A saved message added to the history once, even if it is already there. */
export function withSavedMessage(saved: SavedChatMessage[] | undefined, message: SavedChatMessage): SavedChatMessage[] {
  const all = saved ?? []
  if (all.some((old) => old.id === message.id)) return all
  return [...all, message]
}

/** The newest id in the history (what the live stream starts after), 0 when empty. */
export function newestId(saved: SavedChatMessage[] | undefined): number {
  return (saved ?? []).reduce((most, row) => Math.max(most, row.id), 0)
}

/** True while Buddy's words are still coming. */
export function isBuddyWorking(message: Pick<ChatMessage, "actor" | "status">): boolean {
  return message.actor === "buddy" && message.status !== "done" && message.status !== "failed"
}

/**
 * True when the person said something that wants a reply and Buddy's row for it isn't here yet:
 * the chat shows Buddy thinking straight away instead of a gap.
 */
export function waitingForBuddy(messages: ChatMessage[]): boolean {
  const last = messages[messages.length - 1]
  if (!last || last.actor !== "user") return false
  if (last.state === "failed") return false
  return Boolean(last.expects_reply)
}

/** The Buddy message whose buttons can still be pressed: the newest message, finished, with a suggestion. */
export function liveSuggestionId(messages: ChatMessage[]): number | null {
  const last = messages[messages.length - 1]
  if (!last || last.actor !== "buddy" || last.status !== "done" || !last.suggestion || last.id === null) return null
  return last.id
}

/** Two lists merged by time, oldest first. Ties keep the first list first; unreadable times go last. */
export interface Timed {
  at: string
}

export function mergeByTime<A extends Timed, B extends Timed>(first: A[], second: B[]): (A | B)[] {
  const all: { item: A | B; time: number; order: number }[] = []
  for (const item of [...first, ...second]) {
    const time = Date.parse(item.at)
    all.push({ item, time: Number.isNaN(time) ? Number.POSITIVE_INFINITY : time, order: all.length })
  }
  all.sort((a, b) => (a.time === b.time ? a.order - b.order : a.time - b.time))
  return all.map((entry) => entry.item)
}

/** Unsent messages read back from the browser: anything odd is dropped, a "sending" one is failed (it was cut off). */
export function readUnsent(stored: string | null): UnsentMessage[] {
  if (!stored) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(stored)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const messages: UnsentMessage[] = []
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue
    const { client_id: clientId, text, written_at: writtenAt, about } = item as Record<string, unknown>
    if (typeof clientId !== "string" || typeof text !== "string" || typeof writtenAt !== "string") continue
    if (!cleanMessage(text)) continue
    const message: UnsentMessage = { client_id: clientId, text, written_at: writtenAt, state: "failed" }
    if (about && typeof about === "object" && typeof (about as MessageAbout).question_key === "string") message.about = about as MessageAbout
    messages.push(message)
  }
  return messages
}

/** How ready the kit is, for the strip under the chat's header. */
export type StripTone = "ready" | "skipped" | "working" | "failed" | "part" | "missing"

export interface KitProgress {
  done: number
  total: number
  /** The first row still to do, in Buddy's order. */
  next: KitRowKey | null
  tones: { key: KitRowKey; tone: StripTone }[]
}

/** Buddy's order through the kit (plan §6). */
export const KIT_ORDER: KitRowKey[] = ["report_content", "brand_guideline", "brief", "fonts", "last_year_report", "references"]

/** The kit's progress from each row's tone and the skipped rows. A skipped row counts as done. */
export function kitProgress(tones: Record<KitRowKey, "missing" | "part" | "ready" | "working" | "failed">,
                            skipped: KitRowKey[] | undefined): KitProgress {
  const rows = KIT_ORDER.map((key) => {
    const tone = tones[key]
    const shown: StripTone = tone === "missing" && skipped?.includes(key) ? "skipped" : tone
    return { key, tone: shown }
  })
  const finished = (tone: StripTone) => tone === "ready" || tone === "skipped"
  return {
    done: rows.filter((row) => finished(row.tone)).length,
    total: rows.length,
    next: rows.find((row) => !finished(row.tone))?.key ?? null,
    tones: rows,
  }
}

/**
 * A short fingerprint of what matters in the kit, so the screen can tell the server
 * "the kit changed" only when something did (the server decides if Buddy speaks).
 */
export function kitFingerprint(parts: (string | number | boolean | null | undefined)[]): string {
  return parts.map((part) => (part === null || part === undefined ? "-" : String(part))).join("|")
}
