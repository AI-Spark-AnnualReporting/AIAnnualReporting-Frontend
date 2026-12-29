/**
 * Self-check for the Departments pages' rules. No framework — run it with:
 *   node lib/departmentWorkspace.test.ts
 */

import assert from "node:assert/strict"
import type { CycleSession } from "@/types"
import {
  departmentFilter,
  departmentHint,
  doneSteps,
  finishedSteps,
  nextDepartment,
  nextMissingIndex,
  questionLabel,
  questionStage,
  readStep,
  startingStep,
  visibleAnswer,
  waitsForReview,
} from "./departmentWorkspace.ts"

function session(extra: Partial<CycleSession>): CycleSession {
  return {
    session_id: "s", department_id: "d", department_name: "HR", department_code: "HR",
    status: "in_progress", progress_percentage: 0,
    question_count: 12, pending_question_count: 0, answered_count: 10,
    client_status: null,
    ...extra,
  }
}

// Hints
assert.equal(departmentHint(session({})), "2 answers missing")
assert.equal(departmentHint(session({ answered_count: 11 })), "1 answer missing")
assert.equal(departmentHint(session({ answered_count: 12 })), "Ready to write the draft")
assert.equal(departmentHint(session({ status: "hod_curation", pending_question_count: 1 })), "Questions to review")
assert.equal(departmentHint(session({ status: "submitted" })), "Ready for your review")
assert.equal(departmentHint(session({ status: "assigned", question_count: 0 })), "Questions not ready yet")
assert.equal(departmentHint(session({ status: "approved" })), null)

// The client step
const checking = (client_status: CycleSession["client_status"]) =>
  session({ session_id: client_status ?? "unsent", status: "hod_curation", client_status })
assert.equal(departmentHint(checking(null)), "Questions ready to send")
assert.equal(departmentHint(checking("pending")), "Waiting on client")
assert.equal(departmentHint(checking("responded")), "Client replied, check the answers")
assert.equal(departmentHint(checking("approved")), "Ready to start answering")

// Waiting for the PM's review
assert.equal(waitsForReview(checking("responded")), true)
assert.equal(waitsForReview(checking("pending")), false)
assert.equal(waitsForReview(session({ status: "submitted" })), true)
// Answering has started: nothing to review yet.
assert.equal(waitsForReview(session({ client_status: "approved" })), false)

// Filters
assert.equal(departmentFilter("hod_curation"), "not_started")
assert.equal(departmentFilter("reopened"), "needs_changes")

// Progress
assert.equal(doneSteps(session({ status: "hod_curation" })), 0)
assert.equal(doneSteps(session({})), 1)
assert.equal(doneSteps(session({ answered_count: 12 })), 2)
assert.equal(doneSteps(session({ status: "approved" })), 4)

// Bottom bar: missing answers first; finished departments never.
const waiting = session({ session_id: "waiting", status: "submitted" })
const missing = session({ session_id: "missing" })
assert.equal(nextDepartment([waiting, missing])?.session_id, "missing")
assert.equal(nextDepartment([session({ status: "approved" })]), null)

// A department waiting on the client is never the next one to open.
assert.equal(nextDepartment([checking("pending")]), null)
assert.equal(nextDepartment([checking("pending"), checking(null)])?.session_id, "unsent")
assert.equal(nextDepartment([checking(null), checking("responded")])?.session_id, "responded")

// Steps
assert.equal(startingStep("hod_curation"), "questions")
assert.equal(startingStep("reopened"), "answers")
assert.equal(readStep("draft"), "draft")
assert.equal(readStep("other"), null)

// Timeline ticks: only for work that is really finished
assert.deepEqual(finishedSteps("hod_curation", 0, 12, false), [])
assert.deepEqual(finishedSteps("in_progress", 2, 12, false), ["questions"])
assert.deepEqual(finishedSteps("in_progress", 0, 12, false), ["questions", "answers"])
assert.deepEqual(finishedSteps("submitted", 2, 12, false), ["questions", "headings", "draft"])
assert.deepEqual(finishedSteps("approved", 0, 12, false), ["questions", "answers", "headings", "draft"])
assert.deepEqual(finishedSteps("approved", 0, 12, true), ["questions", "answers", "headings", "draft", "facts"])
assert.deepEqual(finishedSteps("in_progress", 0, 12, false, false), ["questions", "answers"])
assert.deepEqual(finishedSteps("in_progress", 0, 12, false, true), ["questions", "answers", "headings"])
assert.deepEqual(finishedSteps("hod_curation", 0, 12, false, true), [])
assert.equal(readStep("headings"), "headings")

// Answers
assert.equal(visibleAnswer("Information not found in uploaded documents."), "")
assert.equal(visibleAnswer("Twelve."), "Twelve.")
assert.equal(nextMissingIndex(["a", "", "c", ""], 1), 3)
assert.equal(nextMissingIndex(["a", "", "c"], 1), 1)
assert.equal(nextMissingIndex(["a", "b"], 0), null)
assert.equal(nextMissingIndex([], 0), null)

// The label on a question never makes our approval look like the client's.
assert.equal(questionLabel("approved", questionStage(true, true, null)), "Approved to send")
assert.equal(questionLabel("approved", questionStage(true, true, "pending")), "Sent to client")
// Sent back to the client after a reply: waiting again.
assert.equal(questionLabel("approved", questionStage(true, false, "pending")), "Sent to client")
assert.equal(questionLabel("approved", questionStage(true, true, "responded")), null)
assert.equal(questionLabel("approved", questionStage(true, true, "approved")), null)
assert.equal(questionLabel("approved", questionStage(true, false, null)), "Approved")
assert.equal(questionLabel("approved", questionStage(false, true, null)), null)
assert.equal(questionLabel("approved", "done"), null)
assert.equal(questionLabel("pending", "to_send"), "Not approved yet")
assert.equal(questionLabel("rejected", "sent"), "Rejected")

console.log("departmentWorkspace: all checks passed")
