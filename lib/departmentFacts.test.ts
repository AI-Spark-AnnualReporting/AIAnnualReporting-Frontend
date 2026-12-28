/** Self-check, no framework: node lib/departmentFacts.test.ts */
import assert from "node:assert/strict"
import { isPlainNumber, sentenceHasNumber } from "./departmentFacts.ts"

for (const ok of ["2400", "12.5", "-3", "2,400", " 7 "]) assert.equal(isPlainNumber(ok), true, ok)
for (const bad of ["", "12%", "2.4 million", "1.2.3", "about 5"]) assert.equal(isPlainNumber(bad), false, bad)

assert.equal(sentenceHasNumber("Headcount reached 2,400 at year end", "2400"), true)
assert.equal(sentenceHasNumber("Headcount reached 2,400 at year end", "2040"), false)
assert.equal(sentenceHasNumber("Costs fell 3%", "-3"), true, "a fall is written without the minus")
assert.equal(sentenceHasNumber("Growth was 12.50%", "12.5"), true)
assert.equal(sentenceHasNumber("12,400 people", "2400"), false, "part of a longer number")

console.log("departmentFacts: all checks passed")
