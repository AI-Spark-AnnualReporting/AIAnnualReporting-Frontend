"use client"

/**
 * The chat with the design team, saved per report: the history from the server,
 * plus the messages still on their way.
 *
 * A message is shown the moment it is sent, and kept in the browser until the
 * server has it, so a refresh or a lost connection never loses it: the next visit
 * sends it again (the server saves a message once per client id). Nothing here
 * times out (master plan §0.4). Nothing replies yet.
 * Plan: Centriton/.claude/plans/design/saved-chat.md
 */

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { readLocal, writeLocal } from "@/hooks/useKitMaterials"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { customDesignApi, type SavedChatMessage } from "@/lib/api/customDesign"
import {
  chatInOrder, cleanMessage, MAX_MESSAGE_CHARS, newClientId, readUnsent, withSavedMessage,
  type ChatMessage, type UnsentMessage,
} from "@/lib/designChat"

export const chatKey = (cycleId: string) => ["custom-design", "chat", cycleId] as const

/** Where the browser keeps the words typed but not sent yet. */
export const chatDraftKey = (cycleId: string) => `design-chat-draft:${cycleId}`

const unsentKey = (cycleId: string) => `design-chat-unsent:${cycleId}`

/** How often to ask again when the history couldn't be read. */
const LOAD_AGAIN_MS = 5000

export interface DesignChat {
  messages: ChatMessage[]
  /** True until the history is known (the first time only). */
  loading: boolean
  /** True while the history can't be read; it is asked for again by itself. */
  loadFailed: boolean
  /** Sends the text; false when there is nothing to send or it is too long. */
  send: (text: string) => boolean
  retry: (clientId: string) => void
  /** Drops a message that didn't get through. */
  discard: (clientId: string) => void
}

/**
 * The saved chat of one report.
 *
 * @param cycleId the report's cycle
 */
export function useDesignChat(cycleId: string): DesignChat {
  const qc = useQueryClient()
  const history = useQuery({
    queryKey: chatKey(cycleId),
    queryFn: () => customDesignApi.getChatMessages(cycleId),
    // Only this screen writes to it, and every send updates it, so it never goes stale by itself.
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === "error" ? LOAD_AGAIN_MS : false),
  })
  const [unsent, setUnsent] = useState<UnsentMessage[]>([])
  // The browser's copy is written only after the old one was read back, so the first render can't wipe it.
  const restored = useRef(false)

  const changeOne = useCallback((clientId: string, changes: Partial<UnsentMessage>) => {
    setUnsent((all) => all.map((message) => (message.client_id === clientId ? { ...message, ...changes } : message)))
  }, [])

  const deliver = useCallback(async (message: UnsentMessage) => {
    changeOne(message.client_id, { state: "sending", problem: undefined })
    try {
      const saved = await customDesignApi.sendChatMessage(cycleId, message.text, message.client_id)
      qc.setQueryData<SavedChatMessage[]>(chatKey(cycleId), (old) => withSavedMessage(old, saved))
      // A history read that was already on its way could miss this message: read it again.
      void qc.invalidateQueries({ queryKey: chatKey(cycleId) })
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

  const send = useCallback((text: string) => {
    const clean = cleanMessage(text)
    if (!clean || clean.length > MAX_MESSAGE_CHARS) return false
    const message: UnsentMessage = { client_id: newClientId(), text: clean, written_at: new Date().toISOString(), state: "sending" }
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

  return {
    messages: chatInOrder(history.data ?? [], unsent),
    loading: history.isPending,
    loadFailed: history.isError && !history.data,
    send,
    retry,
    discard,
  }
}

/** Why a message didn't get through, in words to show under it. */
function sendProblem(error: MutationError): string {
  if (error?.status === undefined) return "Couldn't reach the server. Check your connection, then try again."
  if (error.status === 422) return readError(error, "This message couldn't be saved. Change it, then try again.")
  return "Couldn't save this message. Try again."
}
