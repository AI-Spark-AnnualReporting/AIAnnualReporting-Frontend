/**
 * Self-check for the Headings page button: its label must match what the click
 * does, and "open" must never be returned when the draft would be rewritten.
 * No framework — run it with:
 *   node lib/session.test.ts
 */

import assert from "node:assert/strict"
import { draftAction } from "./session.ts"

// No draft yet: always write the first one, renamed or not.
assert.equal(draftAction(false, false), "generate")
assert.equal(draftAction(false, true), "generate")

// A draft exists and nothing was renamed: just open it.
assert.equal(draftAction(true, false), "open")

// A draft exists but a heading was renamed: it has to be rewritten.
assert.equal(draftAction(true, true), "rebuild")

console.log("session: all checks passed")
