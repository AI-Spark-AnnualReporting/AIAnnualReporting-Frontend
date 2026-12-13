/**
 * Self-check for the questions deadline rule. No framework — run it with:
 *   node lib/questionsDeadline.test.ts
 */

import assert from "node:assert/strict"
import {
  latestQuestionsDeadline,
  questionsDeadlineHint,
  questionsDeadlineProblem,
  readableDay,
} from "./questionsDeadline.ts"

const TODAY = "2027-01-10"
const CYCLE = "2027-03-15"

// ── Fine dates ────────────────────────────────────────────────────────────
assert.equal(questionsDeadlineProblem("2027-03-14", TODAY, CYCLE), null, "day before the cycle deadline")
assert.equal(questionsDeadlineProblem(TODAY, TODAY, CYCLE), null, "today")
assert.equal(questionsDeadlineProblem("2027-02-01", TODAY, CYCLE), null, "in between")

// ── On or after the cycle deadline ────────────────────────────────────────
const tooLate =
  "The questions deadline must be before the cycle's submission deadline (Mar 15, 2027). " +
  "Pick Mar 14, 2027 or earlier."
assert.equal(questionsDeadlineProblem("2027-03-15", TODAY, CYCLE), tooLate, "same day is refused")
assert.equal(questionsDeadlineProblem("2027-03-16", TODAY, CYCLE), tooLate, "day after is refused")
assert.equal(questionsDeadlineProblem("2030-12-31", TODAY, CYCLE), tooLate, "years after is refused")
// The cycle deadline as the API sends it, with a time part.
assert.equal(questionsDeadlineProblem("2027-03-15", TODAY, "2027-03-15T00:00:00+00:00"), tooLate)

// ── Past dates keep their own message, checked first ─────────────────────
const past = "The deadline can't be in the past. Pick today or a later date."
assert.equal(questionsDeadlineProblem("2027-01-09", TODAY, CYCLE), past)
assert.equal(questionsDeadlineProblem("2026-01-01", TODAY, null), past, "past with no cycle deadline")

// ── The cycle deadline leaves no day at all ──────────────────────────────
const noDayLeft = questionsDeadlineProblem(TODAY, TODAY, TODAY)
assert.ok(noDayLeft?.includes("is today or already passed"), "cycle deadline is today")
assert.ok(noDayLeft?.includes("Ask an admin to move the cycle deadline"))
assert.ok(
  questionsDeadlineProblem(TODAY, TODAY, "2026-12-01")?.includes("already passed"),
  "cycle deadline already passed",
)
// Tomorrow's cycle deadline still leaves today.
assert.equal(questionsDeadlineProblem(TODAY, TODAY, "2027-01-11"), null)

// ── Empty and junk input ──────────────────────────────────────────────────
assert.equal(questionsDeadlineProblem("", TODAY, CYCLE), null, "empty: each form says required itself")
assert.equal(questionsDeadlineProblem("   ", TODAY, CYCLE), null, "spaces only")
assert.equal(questionsDeadlineProblem(null, TODAY, CYCLE), null)
assert.equal(questionsDeadlineProblem(undefined, TODAY, CYCLE), null)
const junk = "That isn't a valid date. Pick one from the calendar."
assert.equal(questionsDeadlineProblem("next friday", TODAY, CYCLE), junk)
assert.equal(questionsDeadlineProblem("2027-02-30", TODAY, CYCLE), junk, "a day that doesn't exist")
assert.equal(questionsDeadlineProblem("<script>", TODAY, CYCLE), junk)
assert.equal(questionsDeadlineProblem("١٤-٠٣-٢٠٢٧", TODAY, CYCLE), junk, "Arabic digits")

// ── Missing or broken cycle deadline: no upper limit, never a crash ──────
assert.equal(questionsDeadlineProblem("2030-01-01", TODAY, null), null)
assert.equal(questionsDeadlineProblem("2030-01-01", TODAY, undefined), null)
assert.equal(questionsDeadlineProblem("2030-01-01", TODAY, ""), null)
assert.equal(questionsDeadlineProblem("2030-01-01", TODAY, "not a date"), null)

// ── The input's max and the hint line ────────────────────────────────────
assert.equal(latestQuestionsDeadline(CYCLE), "2027-03-14")
assert.equal(latestQuestionsDeadline("2027-01-01"), "2026-12-31", "crosses the year")
assert.equal(latestQuestionsDeadline("2028-03-01"), "2028-02-29", "leap year")
assert.equal(latestQuestionsDeadline("2027-03-01"), "2027-02-28", "not a leap year")
assert.equal(latestQuestionsDeadline(null), undefined)
assert.equal(latestQuestionsDeadline("junk"), undefined)
assert.equal(questionsDeadlineHint(CYCLE), "Must be before the cycle deadline (Mar 15, 2027).")
assert.equal(questionsDeadlineHint(undefined), null)

// ── Readable dates never shift a day ─────────────────────────────────────
assert.equal(readableDay("2027-03-05"), "Mar 5, 2027")
assert.equal(readableDay("2027-01-01"), "Jan 1, 2027")

console.log("questionsDeadline: all checks passed")
