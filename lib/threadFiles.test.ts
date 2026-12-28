/**
 * Self-check for thread files. No framework — run it with:
 *   node lib/threadFiles.test.ts
 */

import assert from "node:assert/strict"
import { threadFileDownloadLink, threadFileProblem } from "./threadFiles.ts"

const MB = 1024 * 1024

// Allowed files, whatever the letter case or language of the name.
assert.equal(threadFileProblem({ name: "budget.PDF", size: 10 }), null)
assert.equal(threadFileProblem({ name: "ميزانية.xlsx", size: 50 * MB }), null)

// Refused before anything is sent.
assert.match(threadFileProblem({ name: "setup.exe", size: 10 }) ?? "", /isn't supported/)
assert.match(threadFileProblem({ name: "pdf", size: 10 }) ?? "", /isn't supported/)
assert.match(threadFileProblem({ name: "empty.txt", size: 0 }) ?? "", /is empty/)
assert.match(threadFileProblem({ name: "big.pdf", size: 51 * MB }) ?? "", /up to 50 MB/)

// The link keeps its token and carries the real name safely.
const link = new URL(threadFileDownloadLink("https://s.test/doc.pdf?token=abc", "ميزانية & plan #1.pdf"))
assert.equal(link.searchParams.get("token"), "abc")
assert.equal(link.searchParams.get("download"), "ميزانية & plan #1.pdf")

console.log("threadFiles: all checks passed")
