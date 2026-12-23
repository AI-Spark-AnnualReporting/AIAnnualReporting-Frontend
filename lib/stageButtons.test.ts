/**
 * Self-check for the stage rules behind buttons and banners.
 * No framework — run it with:
 *   node lib/stageButtons.test.ts
 */

import assert from "node:assert/strict"
import { allApprovedBanner, departmentsToRemind, questionCardLabel, resendWaitHours } from "./stageButtons.ts"

// Resend: the server refuses a second resend for 48 hours.
const now = Date.parse("2026-12-23T12:00:00Z")
assert.equal(resendWaitHours(null, now), 0)
assert.equal(resendWaitHours("not a date", now), 0)
assert.equal(resendWaitHours("2026-12-23T10:00:00Z", now), 46)
assert.equal(resendWaitHours("2026-12-21T12:30:00Z", now), 1) // half an hour left still blocks
assert.equal(resendWaitHours("2026-12-21T12:00:00Z", now), 0)
assert.equal(resendWaitHours("2026-12-23T12:05:00Z", now), 48) // resent after the page opened

// Remind All: everyone who still owes a report, nobody else.
const all = ["assigned", "hod_curation", "not_started", "in_progress", "submitted", "reopened", "approved"]
  .map((status) => ({ status }))
assert.deepEqual(departmentsToRemind(all).map((d) => d.status), ["not_started", "in_progress", "reopened"])

// Banner: follows the report. An approval without a report belongs to another cycle of the year.
assert.match(allApprovedBanner(undefined).text, /Analyze the drafts/)
assert.match(allApprovedBanner({ report_approved: true }).text, /Analyze the drafts/)
assert.equal(allApprovedBanner({ report_assembled: true }).title, "Your report is ready to review")
assert.equal(allApprovedBanner({ report_assembled: true, report_approved: true }).title, "Your report is approved")

// Question cards.
assert.equal(questionCardLabel(true, false), "Answer")
assert.equal(questionCardLabel(true, true), "Edit")
assert.equal(questionCardLabel(false, true), "View")
assert.equal(questionCardLabel(false, false), "View")

console.log("stageButtons: all checks passed")
