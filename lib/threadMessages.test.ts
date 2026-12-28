/**
 * Self-check for merging thread messages. No framework — run it with:
 *   node lib/threadMessages.test.ts
 */

import assert from "node:assert/strict"
import { mergeMessages } from "./threadMessages.ts"

const first = { id: "m1", created_at: "2026-12-28T09:01:00Z" }
const second = { id: "m2", created_at: "2026-12-28T09:02:00Z" }
const third = { id: "m3", created_at: "2026-12-28T09:03:00Z" }

// New messages go in by time, and none shows twice.
assert.deepEqual(mergeMessages([first, third], [first, second, third]), [first, second, third])

// An older answer can't remove a message that was just sent.
assert.deepEqual(mergeMessages([first, second], [first]), [first, second])

// Nothing new: the very same list, so the screen isn't redrawn.
const shown = [first]
assert.equal(mergeMessages(shown, [{ ...first }]), shown)

console.log("threadMessages: all checks passed")
