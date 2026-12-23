/**
 * Self-check for the stage rules behind buttons and banners.
 * No framework — run it with:
 *   node lib/stageButtons.test.ts
 */

import assert from "node:assert/strict"
import {
  allApprovedBanner,
  departmentsToRemind,
  finalReportState,
  hasClientAnswers,
  questionCardLabel,
  resendWaitHours,
  reviewedCardStep,
} from "./stageButtons.ts"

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

// Final Report step.
assert.equal(finalReportState(undefined, false), "Pending")
assert.equal(finalReportState({ report_approved: true }, false), "Pending") // another cycle's approval
assert.equal(finalReportState(undefined, true), "Generated")
assert.equal(finalReportState({ report_assembled: true }, false), "Generated")
assert.equal(finalReportState({ report_assembled: true, report_approved: true }, false), "Approved")

// Re-share: warn only when there is something to lose.
assert.equal(hasClientAnswers(undefined), false)
assert.equal(hasClientAnswers({}), false)
assert.equal(hasClientAnswers({ answers: [], strategic_brief: "" } as never), false)
assert.equal(hasClientAnswers({ strategic_brief: "Our brief" } as never), true)

// The Lead's card: never "Assign" while the client step is open.
const card = (required: boolean, status?: string) =>
  reviewedCardStep({ required, share: status ? { status } : null } as never).button
assert.equal(reviewedCardStep(undefined).button, "Open")
assert.equal(card(true), "Send to client")
assert.equal(card(false), "Assign")
assert.equal(card(true, "pending"), "View")
assert.equal(card(true, "responded"), "Review client answers")
assert.equal(card(false, "responded"), "View")
assert.equal(card(true, "approved"), "Assign")
assert.equal(card(false, "approved"), "Assign")

console.log("stageButtons: all checks passed")
