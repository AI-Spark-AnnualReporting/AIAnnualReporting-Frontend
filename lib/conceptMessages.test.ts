/**
 * Self-check for the concept-message primary rule. No framework — run it with:
 *   node lib/conceptMessages.test.ts
 *
 * It exists because two screens now read this rule: the kickoff editor, where
 * picking a primary writes BOTH a `role` tag and a move to the top, and the
 * read-only brief page, which only reads. The fallback-to-position half is what
 * keeps messages written before the `role` field shipped from showing no
 * primary at all.
 */

import assert from "node:assert/strict"
import { noMessageChosen, primaryIndexOf, usesEveryMessage } from "./conceptMessages.ts"
import type { ConceptMessage } from "./api/pm.ts"

const msgs = (...roles: (ConceptMessage["role"] | undefined)[]): ConceptMessage[] =>
  roles.map((role, i) => ({ title: `title ${i}`, description: "body", role }))

// The tag wins wherever it sits — the list is stored primary-first, but a
// refine can return it in another order and the tag is the stronger signal.
assert.equal(primaryIndexOf(msgs("primary", "secondary")), 0, "tagged first")
assert.equal(primaryIndexOf(msgs("secondary", "primary")), 1, "tagged second")
assert.equal(primaryIndexOf(msgs("secondary", "secondary", "primary")), 2, "tagged last")

// No tag at all — pre-`role` messages. Position decides, and generation
// already returns them primary-area-first.
assert.equal(primaryIndexOf(msgs(undefined, undefined)), 0, "untagged falls back to position")
assert.equal(primaryIndexOf(msgs("secondary", "secondary")), 0, "all secondary falls back too")

// Empty list: -1, so `i === primaryIndexOf(list)` can never be true for a row
// that isn't there.
assert.equal(primaryIndexOf([]), -1, "empty list")

// Two primaries shouldn't happen (the editor tags the others secondary), but
// the first one wins rather than the rule throwing.
assert.equal(primaryIndexOf(msgs("primary", "primary")), 0, "first of two primaries")

console.log("primaryIndexOf: all checks passed")

// ── 3 areas x 3 concept messages ──
import {
  blankAreaMessages,
  demotePrimaryOutsideArea,
  primaryAreaIndexOf,
  primaryMessageProblem,
  hasBlankUsedMessage,
  isGrouped,
  messagesOfArea,
  removeAreaMessages,
  setMessageRole,
} from "./conceptMessages"

const g = (area_index: number, role: "primary" | "secondary" | "none", title = "T") =>
  ({ title, description: "copy", area_index, role })

const nine = [0, 1, 2].flatMap((a) => [g(a, "none"), g(a, "none"), g(a, "none")])
assert.ok(isGrouped(nine), "area_index marks the new shape")
assert.ok(!isGrouped(msgs("primary")), "old messages are not grouped")
assert.deepEqual(messagesOfArea(nine, 1).map((x) => x.position), [3, 4, 5], "area 2 = positions 3-5")

const picked = setMessageRole(setMessageRole(nine, 3, "primary"), 4, "primary")
assert.equal(picked[3].role, "secondary", "a new primary demotes the old one in the same area")
assert.equal(picked[4].role, "primary")
// One primary in the whole report: a primary in another area is demoted too.
const moved = setMessageRole(picked, 0, "primary")
assert.equal(moved[4].role, "secondary", "the other area's primary becomes 'use this'")
assert.equal(moved[0].role, "primary")
assert.equal(moved.filter((m) => m.role === "primary").length, 1, "never two primaries")
// Un-ticking "use this" leaves it unused.
assert.equal(setMessageRole(moved, 4, "none")[4].role, "none")

const removed = removeAreaMessages(nine, 0)
assert.equal(removed.length, 6)
assert.deepEqual([...new Set(removed.map((m) => m.area_index))], [0, 1], "indexes close the gap")

assert.equal(blankAreaMessages(2).length, 3)
assert.ok(!hasBlankUsedMessage(blankAreaMessages(2)), "blank but unused is fine")
assert.ok(hasBlankUsedMessage([{ title: "", description: "", area_index: 0, role: "secondary" }]))

const areas = [
  { slogan: "Lead", role: "primary" },
  { slogan: "Used", role: "secondary" },
  { slogan: "Dropped", role: "none" },
]
assert.equal(primaryAreaIndexOf(areas), 0)
const noPrimaryArea = [{ slogan: "x", role: "secondary" }]
assert.equal(primaryAreaIndexOf(noPrimaryArea), -1, "no primary area")

// Enough to send: the primary area + one primary message inside it. Area 2 is
// used with nothing ticked — that's fine.
assert.equal(primaryMessageProblem(areas, setMessageRole(nine, 1, "primary")), null)
// No primary area yet.
assert.equal(
  primaryMessageProblem([{ slogan: "A", role: "secondary" }], nine),
  "Mark one area of focus as Primary first.",
)
// No primary message: names the primary area.
assert.match(primaryMessageProblem(areas, nine) ?? "", /Lead/)
// Primary message in a secondary area: not enough.
assert.match(primaryMessageProblem(areas, setMessageRole(nine, 3, "primary")) ?? "", /Lead/)
// Two primaries (an old 3x3 pick saved before the rule changed).
const twoPrimaries = nine.map((m, k) => (k === 0 || k === 3 ? { ...m, role: "primary" as const } : m))
assert.match(primaryMessageProblem(areas, twoPrimaries) ?? "", /Only one/)
// Blank primary-area name falls back to its number.
assert.match(primaryMessageProblem([{ slogan: "  ", role: "primary" }], nine) ?? "", /Area 1/)

// Switching the primary area: the old primary message becomes "use this".
const leadInArea0 = setMessageRole(nine, 1, "primary")
const afterSwitch = demotePrimaryOutsideArea(leadInArea0, 2)
assert.equal(afterSwitch[1].role, "secondary")
assert.equal(afterSwitch.filter((m) => m.role === "primary").length, 0)
// Nothing to change: the same list back, so callers can skip a save.
assert.equal(demotePrimaryOutsideArea(leadInArea0, 0), leadInArea0)
// No primary area at all (-1): every primary message is demoted.
assert.equal(demotePrimaryOutsideArea(twoPrimaries, -1).filter((m) => m.role === "primary").length, 0)

console.log("conceptMessages: grouped checks passed")

// Nobody chose yet (Spark kicked off before the client): show every message.
const unchosen = [0, 1, 2].map((area) => ({
  title: `area ${area}`, description: "body", role: "none" as const, area_index: area,
}))
assert.equal(noMessageChosen(unchosen), true, "all none")
assert.equal(noMessageChosen(unchosen.map((m) => ({ ...m, role: undefined }))), true, "no role saved")
assert.equal(noMessageChosen(setMessageRole(unchosen, 1, "secondary")), false, "one is used")
// Old cycles (no area_index) and an empty list keep their own display.
assert.equal(noMessageChosen(msgs("none", "none")), false, "old shape")
assert.equal(noMessageChosen([]), false, "empty")

console.log("conceptMessages: nobody-chose checks passed")

// The client's choices are saved when they send, but count once approved.
const chosen = setMessageRole(unchosen, 1, "secondary")
assert.equal(usesEveryMessage(chosen, true, false), true, "batches, sent but not approved")
assert.equal(usesEveryMessage(chosen, true, true), false, "batches, approved")
assert.equal(usesEveryMessage(chosen, false, false), false, "not batches: as before")
assert.equal(usesEveryMessage(unchosen, false, false), true, "nobody chose")
assert.equal(usesEveryMessage([], true, false), false, "no messages at all")

console.log("conceptMessages: approval checks passed")
