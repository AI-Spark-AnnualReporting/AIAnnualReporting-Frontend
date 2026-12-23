// The one place that turns dates and times into text.
//
//   eventTime      something that happened: "5 minutes ago", then "21 Dec 2026"
//   eventDateTime  the same for history screens: "21 Dec 2026, 14:32"
//   onEvent        the same inside a sentence: "5 minutes ago" / "on 21 Dec 2026"
//   fullDateTime   hover text: "21 Dec 2026, 14:32 (GMT+3)"
//   plainDate      a deadline or plan date; the day never shifts
//   riyadhDate     certificate dates, which must match the printed PDF
//
// Events follow the viewer's own time zone. In a component prefer <EventTime>,
// which adds the hover text and keeps counting while the page is open.

export type TimeInput = string | number | null | undefined

const EMPTY = "—"
const MINUTE_MS = 60_000
const DAY_MINUTES = 24 * 60
// A clock a little out of step can put an event just ahead of "now".
const CLOCK_DRIFT_MINUTES = 5
// Saudi Arabia is UTC+3 all year.
const RIYADH_OFFSET_MS = 3 * 60 * MINUTE_MS
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
// Our own names: the browser's en-GB short form of September is "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function twoDigits(n: number): string {
  return String(n).padStart(2, "0")
}

/** The input as a Date, or null when it is empty or not a time. */
function toDate(input: TimeInput): Date | null {
  if (input === null || input === undefined || input === "") return null
  const date = new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

function isDateOnly(input: TimeInput): boolean {
  return typeof input === "string" && DATE_ONLY.test(input)
}

/** "21 Dec 2026" in the viewer's time zone. */
function localDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** "21 Dec 2026", reading the date's UTC day. */
function utcDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** "14:32" in the viewer's time zone. */
function localTime(d: Date): string {
  return `${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`
}

/** The viewer's offset at that moment: "GMT+3", "GMT+5:30", "GMT". */
function zoneLabel(d: Date): string {
  const offset = -d.getTimezoneOffset()
  if (offset === 0) return "GMT"
  const hours = Math.floor(Math.abs(offset) / 60)
  const minutes = Math.abs(offset) % 60
  const sign = offset > 0 ? "+" : "-"
  return `GMT${sign}${hours}${minutes ? `:${twoDigits(minutes)}` : ""}`
}

/** "Just now", "5 minutes ago", "3 hours ago"; null when it isn't recent. */
function agoText(d: Date, nowMs: number): string | null {
  const minutes = Math.floor((nowMs - d.getTime()) / MINUTE_MS)
  if (minutes < -CLOCK_DRIFT_MINUTES || minutes >= DAY_MINUTES) return null
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`
  const hours = Math.floor(minutes / 60)
  return `${hours} hour${hours === 1 ? "" : "s"} ago`
}

/** An event: time ago under 24 hours, then "21 Dec 2026". "—" when empty. */
export function eventTime(input: TimeInput, nowMs: number = Date.now()): string {
  // A bare date has no time to count from.
  if (isDateOnly(input)) return plainDate(input as string)
  const date = toDate(input)
  if (!date) return EMPTY
  return agoText(date, nowMs) ?? localDate(date)
}

/** An event on a history screen: time ago, then "21 Dec 2026, 14:32". */
export function eventDateTime(input: TimeInput, nowMs: number = Date.now()): string {
  if (isDateOnly(input)) return plainDate(input as string)
  const date = toDate(input)
  if (!date) return EMPTY
  return agoText(date, nowMs) ?? exactDateTime(input)
}

/** An event after a verb: "just now", "5 minutes ago", "on 21 Dec 2026". Empty text when empty. */
export function onEvent(input: TimeInput, nowMs: number = Date.now(), withTime = false): string {
  const date = toDate(input)
  if (!date) return ""
  const ago = isDateOnly(input) ? null : agoText(date, nowMs)
  if (ago) return ago === "Just now" ? "just now" : ago
  return `on ${withTime ? eventDateTime(input, nowMs) : eventTime(input, nowMs)}`
}

/** "21 Dec 2026, 14:32", never as time ago (a scheduled send, for example). */
export function exactDateTime(input: TimeInput): string {
  const date = toDate(input)
  return date ? `${localDate(date)}, ${localTime(date)}` : EMPTY
}

/** Hover text: "21 Dec 2026, 14:32 (GMT+3)". Undefined when there is nothing to add. */
export function fullDateTime(input: TimeInput): string | undefined {
  const date = toDate(input)
  if (!date || isDateOnly(input)) return undefined
  return `${exactDateTime(input)} (${zoneLabel(date)})`
}

/** A calendar date with no time zone: "2027-03-31" → "31 Mar 2027" everywhere. */
export function plainDate(input: string | null | undefined): string {
  if (!input) return EMPTY
  const date = toDate(`${input.slice(0, 10)}T00:00:00Z`)
  return date ? utcDate(date) : EMPTY
}

/** The Riyadh day of a moment: "23 Dec 2026". */
export function riyadhDate(input: TimeInput): string {
  const date = toDate(input)
  return date ? utcDate(new Date(date.getTime() + RIYADH_OFFSET_MS)) : EMPTY
}
