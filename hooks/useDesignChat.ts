"use client"

/**
 * The chat with Design Buddy, saved per report: the history, the live stream of
 * Buddy's words as they are written, the person's messages and button presses.
 *
 * A message is shown the moment it is sent and kept in the browser until the
 * server has it, so a refresh or a lost connection never loses it (the server
 * saves a message once per client id). The stream reads what the server saved,
 * so a refresh mid-reply simply picks the reply up again. Nothing here times
 * out (master plan §0.4): only the server says a reply failed.
 * Plans: Centriton/.claude/plans/design/saved-chat.md and design-buddy-welcome.md
 */

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { materialsKey, readLocal, writeLocal } from "@/hooks/useKitMaterials"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import {
  customDesignApi, streamChat, type BuddyButton, type HighlightTarget, type KitMaterials, type MessageAbout, type SavedChatMessage,
} from "@/lib/api/customDesign"
import {
  chatInOrder, cleanMessage, isBuddyWorking, liveSuggestionId, MAX_MESSAGE_CHARS, newClientId, newestId, readUnsent,
  waitingForBuddy, withRow, type ChatMessage, type UnsentMessage,
} from "@/lib/designChat"
import type { QuestionAnswer } from "@/lib/designTalk"

export const chatKey = (cycleId: string) => ["custom-design", "chat", cycleId] as const

/** Where the browser keeps the words typed but not sent yet. */
export const chatDraftKey = (cycleId: string) => `design-chat-draft:${cycleId}`

const unsentKey = (cycleId: string) => `design-chat-unsent:${cycleId}`

/** How often to ask again when the history couldn't be read. */
const LOAD_AGAIN_MS = 5000
/** Pauses before the live stream connects again: after a normal end, a cut-off, a refusal. */
const AGAIN_AFTER_END_MS = 300
const AGAIN_AFTER_LOSS_MS = 2000
const AGAIN_AFTER_REFUSAL_MS = 5000
/** The kit can change several times in a row (an upload, then its reading): tell the server once. */
const KIT_CHANGED_AFTER_MS = 1500

export interface DesignChatEvents {
  /** Buddy (or its Yes button) saved an answer for the person. */
  onAnswerSaved?: (questionKey: string, answer: QuestionAnswer) => void
  /** Buddy pointed at a place on the screen, in a message that just arrived. */
  onHighlight?: (target: HighlightTarget) => void
}

export interface DesignChat {
  messages: ChatMessage[]
  /** True until the history is known (the first time only). */
  loading: boolean
  /** True while the history can't be read; it is asked for again by itself. */
  loadFailed: boolean
  /** Show Buddy thinking: the person spoke and Buddy's row isn't here yet. */
  thinking: boolean
  /** The Buddy message whose buttons can be pressed, or null. */
  liveId: number | null
  /** The button being pressed now, and why the last press didn't work. */
  pressing: { messageId: number; action: string } | null
  pressProblem: { messageId: number; text: string } | null
  /** Sends the text; false when there is nothing to send or it is too long. */
  send: (text: string, about?: MessageAbout) => boolean
  retry: (clientId: string) => void
  /** Drops a message that didn't get through. */
  discard: (clientId: string) => void
  /** Saves a button press (and does its server effect). */
  press: (messageId: number, button: BuddyButton & { text?: string }) => void
  /** Try again on Buddy's failed reply. */
  retryReply: (messageId: number) => void
  /** The kit changed on screen; the server decides whether Buddy says something. */
  kitChanged: () => void
  /** Forget everything shown and read the chat again (after Start over). */
  reload: () => void
  /** True for a message that arrived while the chat was open (its words type in). */
  isFresh: (id: number | null) => boolean
}

/**
 * The saved chat of one report.
 *
 * @param cycleId the report's cycle
 * @param events what the screen does when Buddy saves an answer or points at something
 */
export function useDesignChat(cycleId: string, events: DesignChatEvents = {}): DesignChat {
  const qc = useQueryClient()
  const history = useQuery({
    queryKey: chatKey(cycleId),
    queryFn: () => customDesignApi.getChatMessages(cycleId),
    // The live stream keeps it current, so it never goes stale by itself.
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === "error" ? LOAD_AGAIN_MS : false),
  })
  const [unsent, setUnsent] = useState<UnsentMessage[]>([])
  const [pressing, setPressing] = useState<DesignChat["pressing"]>(null)
  const [pressProblem, setPressProblem] = useState<DesignChat["pressProblem"]>(null)
  // The browser's copy is written only after the old one was read back, so the first render can't wipe it.
  const restored = useRef(false)
  // Buddy rows already acted on (their saved answer, their highlight), so a row seen twice acts once.
  const handled = useRef<Set<number> | null>(null)
  // Buddy's finished messages when the chat opened: shown whole, not typed in again.
  const [openedWith, setOpenedWith] = useState<Set<number> | null>(null)
  const latestEvents = useRef(events)
  useEffect(() => { latestEvents.current = events })
  const loaded = history.data !== undefined

  // What was already finished when the chat opened is history: it isn't typed in again.
  if (loaded && openedWith === null) setOpenedWith(finishedBuddyIds(history.data))

  const actOn = useCallback((row: SavedChatMessage) => {
    const done = handled.current
    if (!done || row.actor !== "buddy" || row.status !== "done" || done.has(row.id)) return
    done.add(row.id)
    if (row.answer_saved) latestEvents.current.onAnswerSaved?.(row.answer_saved.question_key, row.answer_saved.answer)
    if (row.highlight) latestEvents.current.onHighlight?.(row.highlight)
  }, [])

  const takeRow = useCallback((row: SavedChatMessage) => {
    qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => withRow(old, row))
    actOn(row)
  }, [actOn, cycleId, qc])

  // The live stream: connects once the history is known, and again whenever it ends.
  useEffect(() => {
    if (!loaded) return
    // What was already finished when the chat opened doesn't point or save again.
    if (handled.current === null) handled.current = finishedBuddyIds(qc.getQueryData<SavedChatMessage[]>(chatKey(cycleId)) ?? [])
    const control = new AbortController()
    let stopped = false
    const run = async () => {
      while (!stopped) {
        const after = newestId(qc.getQueryData<SavedChatMessage[]>(chatKey(cycleId)))
        const how = await streamChat(cycleId, after, takeRow, control.signal)
        if (stopped) return
        const pause = how === "ended" ? AGAIN_AFTER_END_MS : how === "refused" ? AGAIN_AFTER_REFUSAL_MS : AGAIN_AFTER_LOSS_MS
        await new Promise((resolve) => window.setTimeout(resolve, pause))
      }
    }
    void run()
    return () => {
      stopped = true
      control.abort()
    }
  }, [cycleId, loaded, qc, takeRow])

  // The chat is on screen: Buddy welcomes, or carries on, or says what changed. Asked again until it gets through.
  useEffect(() => {
    if (!loaded) return
    let timer: number | undefined
    let stopped = false
    const ask = () => {
      customDesignApi.openChat(cycleId).catch(() => {
        if (!stopped) timer = window.setTimeout(ask, LOAD_AGAIN_MS)
      })
    }
    ask()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [cycleId, loaded])

  const changeOne = useCallback((clientId: string, changes: Partial<UnsentMessage>) => {
    setUnsent((all) => all.map((message) => (message.client_id === clientId ? { ...message, ...changes } : message)))
  }, [])

  const deliver = useCallback(async (message: UnsentMessage) => {
    changeOne(message.client_id, { state: "sending", problem: undefined })
    try {
      const saved = await customDesignApi.sendChatMessage(cycleId, message.text, message.client_id, message.about)
      qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => withRow(old, saved))
      setUnsent((all) => all.filter((item) => item.client_id !== message.client_id))
    } catch (error) {
      changeOne(message.client_id, { state: "failed", problem: sendProblem(error as MutationError) })
    }
  }, [changeOne, cycleId, qc])

  // Messages left unsent by an earlier visit come back, and are sent again.
  useEffect(() => {
    const left = readUnsent(readLocal(unsentKey(cycleId)))
    if (left.length === 0) {
      restored.current = true
      return
    }
    // After the first paint, so the server's page and the browser's first render agree.
    const timer = window.setTimeout(() => {
      restored.current = true
      setUnsent(left)
      for (const message of left) void deliver(message)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [cycleId, deliver])

  useEffect(() => {
    if (!restored.current) return
    writeLocal(unsentKey(cycleId), unsent.length > 0 ? JSON.stringify(unsent) : null)
  }, [cycleId, unsent])

  const send = useCallback((text: string, about?: MessageAbout) => {
    const clean = cleanMessage(text)
    if (!clean || clean.length > MAX_MESSAGE_CHARS) return false
    const message: UnsentMessage = {
      client_id: newClientId(), text: clean, written_at: new Date().toISOString(), state: "sending", ...(about ? { about } : {}),
    }
    setUnsent((all) => [...all, message])
    void deliver(message)
    return true
  }, [deliver])

  const retry = useCallback((clientId: string) => {
    const message = unsent.find((item) => item.client_id === clientId)
    if (message && message.state === "failed") void deliver(message)
  }, [deliver, unsent])

  const discard = useCallback((clientId: string) => {
    setUnsent((all) => all.filter((item) => item.client_id !== clientId))
  }, [])

  const pressedIds = useRef<Map<string, string>>(new Map())
  const press = useCallback((messageId: number, button: BuddyButton & { text?: string }) => {
    if (pressing) return
    setPressing({ messageId, action: button.action })
    setPressProblem(null)
    // The same press tried again keeps its id, so the server saves it once.
    const pressKey = `${messageId}:${button.action}:${button.row ?? ""}`
    const clientId = pressedIds.current.get(pressKey) ?? newClientId()
    pressedIds.current.set(pressKey, clientId)
    customDesignApi.pressButton(cycleId, button, messageId, clientId).then((saved) => {
      qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => withRow(old, saved))
      const effect = saved.effect
      if (effect?.answer_saved) latestEvents.current.onAnswerSaved?.(effect.answer_saved.question_key, effect.answer_saved.answer)
      if (effect?.brief_saved) {
        const brief = effect.brief_saved
        qc.setQueryData<KitMaterials>(materialsKey(cycleId), (kit) => (kit ? { ...kit, brief } : kit))
      }
      if (effect?.skipped || effect?.brief_saved) void qc.invalidateQueries({ queryKey: materialsKey(cycleId) })
    }, (error: MutationError) => {
      setPressProblem({ messageId, text: readError(error, "That didn't get through. Try again.") })
    }).finally(() => setPressing(null))
  }, [cycleId, pressing, qc])

  const retryReply = useCallback((messageId: number) => {
    // Shown as thinking at once; the stream brings the new words.
    qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => (old ?? []).map((row) => (
      row.id === messageId ? { ...row, status: "thinking", text: "" } : row)))
    customDesignApi.retryReply(cycleId, messageId).catch(() => {
      qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => (old ?? []).map((row) => (
        row.id === messageId ? { ...row, status: "failed" } : row)))
    })
  }, [cycleId, qc])

  const kitTimer = useRef<number | undefined>(undefined)
  const kitChanged = useCallback(() => {
    window.clearTimeout(kitTimer.current)
    kitTimer.current = window.setTimeout(() => {
      customDesignApi.kitChanged(cycleId).catch(() => undefined)
    }, KIT_CHANGED_AFTER_MS)
  }, [cycleId])
  useEffect(() => () => window.clearTimeout(kitTimer.current), [])

  const reload = useCallback(() => {
    handled.current = null
    setOpenedWith(null)
    void qc.resetQueries({ queryKey: chatKey(cycleId) })
  }, [cycleId, qc])

  const messages = chatInOrder(history.data ?? [], unsent)
  return {
    messages,
    loading: history.isPending,
    loadFailed: history.isError && !history.data,
    thinking: waitingForBuddy(messages) && !messages.some(isBuddyWorking),
    liveId: liveSuggestionId(messages),
    pressing,
    pressProblem,
    send,
    retry,
    discard,
    press,
    retryReply,
    kitChanged,
    reload,
    isFresh: (id) => id !== null && openedWith !== null && !openedWith.has(id),
  }
}

/** Buddy's finished messages in the history. */
function finishedBuddyIds(rows: SavedChatMessage[]): Set<number> {
  return new Set(rows.filter((row) => row.actor === "buddy" && row.status === "done").map((row) => row.id))
}

/** Why a message didn't get through, in words to show under it. */
function sendProblem(error: MutationError): string {
  if (error?.status === undefined) return "Couldn't reach the server. Check your connection, then try again."
  if (error.status === 422) return readError(error, "This message couldn't be saved. Change it, then try again.")
  return "Couldn't save this message. Try again."
}
