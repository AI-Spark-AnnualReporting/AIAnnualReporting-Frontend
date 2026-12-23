/**
 * Self-check for the shared date rules. No framework — run it with:
 *   node lib/time.test.ts
 */

import assert from "node:assert/strict"
import { eventDateTime, eventTime, fullDateTime, onEvent, plainDate, riyadhDate } from "./time.ts"

const NOW = new Date("2026-12-23T12:00:00Z").getTime()
const before = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()

process.env.TZ = "UTC"
assert.equal(eventTime(before(0), NOW), "Just now")
assert.equal(eventTime(before(1), NOW), "1 minute ago")
assert.equal(eventTime(before(59), NOW), "59 minutes ago")
assert.equal(eventTime(before(23 * 60 + 59), NOW), "23 hours ago")
assert.equal(eventTime(before(24 * 60), NOW), "22 Dec 2026")
assert.equal(eventTime(before(-3), NOW), "Just now")
assert.equal(eventTime("2026-12-23", NOW), "23 Dec 2026")
assert.equal(eventTime(null, NOW), "—")
assert.equal(eventTime("not a time", NOW), "—")
assert.equal(onEvent(before(5), NOW), "5 minutes ago")
assert.equal(onEvent("2026-12-20T14:32:00Z", NOW, true), "on 20 Dec 2026, 14:32")

// 1:00 AM on 21 Dec in Riyadh, still 20 Dec in London.
const LATE = "2026-12-20T22:00:00Z"
process.env.TZ = "Asia/Riyadh"
assert.equal(eventDateTime(LATE, NOW), "21 Dec 2026, 01:00")
assert.equal(fullDateTime(LATE), "21 Dec 2026, 01:00 (GMT+3)")
process.env.TZ = "Europe/London"
assert.equal(eventTime(LATE, NOW), "20 Dec 2026")
for (const zone of ["Asia/Riyadh", "Europe/London", "America/New_York"]) {
  process.env.TZ = zone
  assert.equal(plainDate("2027-03-31"), "31 Mar 2027")
  assert.equal(riyadhDate(LATE), "21 Dec 2026")
}

console.log("time.test.ts: all checks passed")
