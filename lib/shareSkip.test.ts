/**
 * Self-check for the "Spark does it without the client" rule. No framework —
 * run it with:
 *   node lib/shareSkip.test.ts
 *
 * It exists because the rule is a MIRROR of share_service on the backend, and
 * because the same database field means two things: on the areas gate it is an
 * early kickoff, on the questionnaire / brief it is Spark doing the step. Mixing
 * them up would show "Done without client" on an areas gate still owed by the
 * client, or hide the Skip approval box when it should be offered.
 */

import assert from "node:assert/strict"
import { canSkipClient, wentAheadWithoutClient } from "./shareSkip.ts"
import type { ShareRequest, ShareStage, ShareStatus } from "./api/share.ts"

function share(stage: ShareStage, status: ShareStatus, skippedAt?: string): ShareRequest {
  return {
    id: "s1",
    cycle_id: "c1",
    stage,
    status,
    url: "",
    client_email: "",
    email_status: "pending",
    reminder_count: 0,
    revision_count: 0,
    response: {},
    continued_without_client_at: skippedAt ?? null,
  } as ShareRequest
}

const AT = "2026-12-07T10:00:00Z"

// Done without the client: questionnaire and brief only.
assert.equal(wentAheadWithoutClient(share("questionnaire", "approved", AT)), true)
assert.equal(wentAheadWithoutClient(share("brief", "approved", AT)), true)
// The areas gate's early kickoff is a different thing.
assert.equal(wentAheadWithoutClient(share("areas", "pending", AT)), false)
assert.equal(wentAheadWithoutClient(share("areas", "approved", AT)), false)
// A normal client sign-off is not Spark's own.
assert.equal(wentAheadWithoutClient(share("brief", "approved")), false)
assert.equal(wentAheadWithoutClient(null), false)
assert.equal(wentAheadWithoutClient(undefined), false)

// Either/or: the box is offered only while the gate has never been shared.
assert.equal(canSkipClient(null), true)
assert.equal(canSkipClient(undefined), true)
for (const status of ["pending", "responded", "approved"] as ShareStatus[]) {
  assert.equal(canSkipClient(share("questionnaire", status)), false, `shared + ${status}`)
}
// Already done by Spark: nothing left to choose.
assert.equal(canSkipClient(share("brief", "approved", AT)), false)

console.log("shareSkip: all checks passed")
