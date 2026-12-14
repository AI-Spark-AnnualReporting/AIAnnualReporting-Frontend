/**
 * Self-check for failedDepartmentsMessage. No framework — run it with:
 *   node lib/kickoffResult.test.ts
 */

import assert from "node:assert/strict"
import { failedDepartmentsMessage } from "./kickoffResult.ts"

assert.equal(failedDepartmentsMessage(undefined), null)
assert.equal(failedDepartmentsMessage([]), null)
assert.match(failedDepartmentsMessage(["IT"]) ?? "", /for IT\. .* on its row/)
assert.match(failedDepartmentsMessage(["IT", "Legal", "HR"]) ?? "", /for IT, Legal and HR\. .* on their row/)

console.log("kickoffResult: ok")
