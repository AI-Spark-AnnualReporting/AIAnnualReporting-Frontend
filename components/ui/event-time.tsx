"use client"

import { useEffect, useState } from "react"
import { eventDateTime, eventTime, fullDateTime, onEvent, type TimeInput } from "@/lib/time"

const REFRESH_MS = 60_000

/** The current time, moved on once a minute so "5 minutes ago" keeps counting. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])
  return now
}

interface EventTimeProps {
  value: TimeInput
  /** History screens: keep the time next to the date after 24 hours. */
  withTime?: boolean
  /** After a verb: "Sent just now", "Sent on 21 Dec 2026". */
  inSentence?: boolean
}

/** When something happened, with the exact time on hover. */
export function EventTime({ value, withTime = false, inSentence = false }: EventTimeProps) {
  // Up to a minute behind, which the time rules allow for.
  const now = useNow()
  let text: string
  if (inSentence) text = onEvent(value, now, withTime)
  else if (withTime) text = eventDateTime(value, now)
  else text = eventTime(value, now)
  return <span title={fullDateTime(value)}>{text}</span>
}
