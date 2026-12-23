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
  nextDepartment,
  nextMissingIndex,
  readStep,
  startingStep,
  visibleAnswer,
} from "./departmentWorkspace.ts"

function session(extra: Partial<CycleSession>): CycleSession {
  return {
    session_id: "s", department_id: "d", department_name: "HR", department_code: "HR",
    status: "in_progress", progress_percentage: 0,
    question_count: 12, pending_question_count: 0, answered_count: 10,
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

// Steps
assert.equal(startingStep("hod_curation"), "questions")
assert.equal(startingStep("reopened"), "answers")
assert.equal(readStep("draft"), "draft")
assert.equal(readStep("other"), null)

// Answers
assert.equal(visibleAnswer("Information not found in uploaded documents."), "")
assert.equal(visibleAnswer("Twelve."), "Twelve.")
assert.equal(nextMissingIndex(["a", "", "c", ""], 1), 3)
assert.equal(nextMissingIndex(["a", "", "c"], 1), 1)
assert.equal(nextMissingIndex(["a", "b"], 0), null)
assert.equal(nextMissingIndex([], 0), null)

console.log("departmentWorkspace: all checks passed")
