/**
 * Self-check for the Headings page button: its label must match what the click
 * does, and "open" must never be returned when the draft would be rewritten.
 * No framework — run it with:
 *   node lib/session.test.ts
 */

import assert from "node:assert/strict"
import { allQuestionsAnswered, draftAction } from "./session.ts"

// No draft yet: always write the first one, renamed or not.
assert.equal(draftAction(false, false), "generate")
assert.equal(draftAction(false, true), "generate")

// A draft exists and nothing was renamed: just open it.
assert.equal(draftAction(true, false), "open")

// A draft exists but a heading was renamed: it has to be rewritten.
assert.equal(draftAction(true, true), "rebuild")

// The checklist ticks "All questions answered" only when every current question has an answer.
const question = (id: string) => ({ question_id: id, question: "?", order: 1 })
const answer = (id: string, text: string) => ({ question_id: id, question: "?", answer: text })
const questions = [question("q1"), question("q2")]
assert.equal(allQuestionsAnswered({ questions, answers: [answer("q1", "Yes")] }), false)
assert.equal(allQuestionsAnswered({ questions, answers: [answer("q1", "Yes"), answer("q2", "  ")] }), false)
assert.equal(allQuestionsAnswered({ questions, answers: [answer("q1", "Yes"), answer("old", "Yes")] }), false)
assert.equal(allQuestionsAnswered({ questions, answers: [answer("q1", "Yes"), answer("q2", "N/A")] }), true)
assert.equal(allQuestionsAnswered({ questions: [], answers: [] }), false)

console.log("session: all checks passed")
