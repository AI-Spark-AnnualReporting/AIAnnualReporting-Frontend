"use client"

import { useEffect, useRef, useState } from "react"
import { pmApi, type BatchChoicesInput } from "@/lib/api/pm"

/** Wait this long after the last change before saving, so quick clicks make one save. */
const SAVE_DELAY_MS = 1_000
/** Wait this long before trying a failed save again. */
const RETRY_DELAY_MS = 5_000

export type ChoicesSaveStatus = "saved" | "saving" | "failed"

export interface ChoicesAutoSave {
  status: ChoicesSaveStatus
  /** Failed saves in a row (the page offers "Try again" after a few). */
  failures: number
  /** Save now, without waiting (the "Try again" link). */
  retryNow: () => void
}

/**
 * Auto-save a batch screen's choices on the server (plan
 * batch-choices-server-save.md, user decision 2026-12-10).
 *
 * `choices` are the screen's current choices; null until they are loaded. The
 * first choices seen count as saved (they came from the server). Each change
 * saves SAVE_DELAY_MS after the last one. Only one save runs at a time: a
 * change made during a save is sent right after it, so the latest always wins.
 * A failed save is tried again every RETRY_DELAY_MS.
 *
 * The page keeps "Continue" and "Go ahead" disabled until status is "saved"
 * (user decision 2026-12-10: nothing moves forward half-saved).
 *
 * Refs hold the latest and last-saved choices because the timers run outside
 * React's render: they must read what is current when they fire, not what was
 * current when they were set.
 */
export function useBatchChoicesAutoSave(
  cycleId: string,
  batchNo: number,
  choices: BatchChoicesInput | null,
): ChoicesAutoSave {
  const [status, setStatus] = useState<ChoicesSaveStatus>("saved")
  const [failures, setFailures] = useState(0)
  const latest = useRef<string | null>(null)
  const savedJson = useRef<string | null>(null)
  const saving = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sendRef = useRef<() => void>(() => {})

  // The save itself. Kept in a ref so the timers always call the current one.
  useEffect(() => {
    sendRef.current = async () => {
      timer.current = null
      const body = latest.current
      if (saving.current || body === null) return
      if (body === savedJson.current) {
        setStatus("saved")
        return
      }
      saving.current = true
      setStatus("saving")
      try {
        await pmApi.saveBatchChoices(cycleId, batchNo, JSON.parse(body) as BatchChoicesInput)
        savedJson.current = body
        saving.current = false
        setFailures(0)
        // Changes made while saving: send them now.
        if (latest.current !== body) sendRef.current()
        else setStatus("saved")
      } catch {
        saving.current = false
        setFailures((n) => n + 1)
        setStatus("failed")
        timer.current = setTimeout(() => sendRef.current(), RETRY_DELAY_MS)
      }
    }
  }, [cycleId, batchNo])

  // Each change: wait SAVE_DELAY_MS after the last one, then save.
  const json = choices ? JSON.stringify(choices) : null
  useEffect(() => {
    if (json === null) return
    latest.current = json
    if (savedJson.current === null) {
      savedJson.current = json
      return
    }
    if (json === savedJson.current && !saving.current) {
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      setStatus("saved")
      return
    }
    setStatus((now) => (now === "failed" ? now : "saving"))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => sendRef.current(), SAVE_DELAY_MS)
  }, [json])

  // Leaving the page with a save still waiting: send it at once.
  useEffect(() => {
    return () => {
      if (!timer.current) return
      clearTimeout(timer.current)
      const body = latest.current
      if (body !== null && body !== savedJson.current) {
        pmApi.saveBatchChoices(cycleId, batchNo, JSON.parse(body) as BatchChoicesInput).catch(() => {})
      }
    }
  }, [cycleId, batchNo])

  // Closing the tab while a save is waiting or failed: the browser asks first.
  useEffect(() => {
    if (status === "saved") return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [status])

  const retryNow = () => {
    if (timer.current) clearTimeout(timer.current)
    sendRef.current()
  }

  return { status, failures, retryNow }
}
