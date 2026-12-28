/**
 * Pure helpers for the saved chat with the design team. No React here, so it is
 * easy to test.
 * Plan: Centriton/.claude/plans/design/saved-chat.md
 */

import type { SavedChatMessage } from "@/lib/api/customDesign"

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
}

/** One message as the chat shows it. */
export interface ChatMessage {
  client_id: string | null
  /** The saved row's id; null until saved. */
  id: number | null
  actor: string
  text: string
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
  const shown: ChatMessage[] = saved.map((message) => ({
    client_id: message.client_id,
    id: message.id,
    actor: message.actor,
    text: message.text,
    at: message.created_at,
    state: "saved",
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
    })
  }
  return shown
}

/** A saved message added to the history once, even if it is already there. */
export function withSavedMessage(saved: SavedChatMessage[] | undefined, message: SavedChatMessage): SavedChatMessage[] {
  const all = saved ?? []
  if (all.some((old) => old.id === message.id)) return all
  return [...all, message]
}

/** Something in the chat with a time: an answer to a question, or a message. */
export interface Timed {
  at: string
}

/**
 * Two lists merged by time, oldest first. Ties keep the first list first. A time
 * that can't be read goes last, so it never jumps above older messages.
 */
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
    const { client_id: clientId, text, written_at: writtenAt } = item as Record<string, unknown>
    if (typeof clientId !== "string" || typeof text !== "string" || typeof writtenAt !== "string") continue
    if (!cleanMessage(text)) continue
    messages.push({ client_id: clientId, text, written_at: writtenAt, state: "failed" })
  }
  return messages
}
