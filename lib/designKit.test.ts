/**
 * Self-check for the Design kit helpers. Run: node --test --experimental-strip-types lib/designKit.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  brandFileProblem, brandStateLine, inkOn, isWorking, kitDotTone, latestProgress, MAX_BRAND_BYTES, normaliseHex, recentFinds,
} from "./designKit.ts"

test("file checks speak plainly", () => {
  assert.equal(brandFileProblem({ name: "guide.docx", size: 10 }), "The brand guideline must be a PDF file.")
  assert.match(brandFileProblem({ name: "guide.pdf", size: 0 }) ?? "", /empty/)
  assert.match(brandFileProblem({ name: "guide.pdf", size: MAX_BRAND_BYTES + 1 }) ?? "", /50 MB/)
  assert.equal(brandFileProblem({ name: "Brand Guide.PDF", size: 14_700_000 }), null)
})

test("state lines", () => {
  assert.equal(brandStateLine("missing"), "Needed — click to upload")
  assert.equal(brandStateLine("ready", "6 colours"), "6 colours")
  assert.equal(brandStateLine("failed", null, "Password-protected"), "Password-protected")
  assert.equal(isWorking("reading"), true)
  assert.equal(isWorking("ready"), false)
})

test("island progress and finds", () => {
  const events = [
    { kind: "status", data: { total: 182, done: 0 } },
    { kind: "progress", data: { total: 182, done: 1 } },
    { kind: "found", data: {} },
    { kind: "progress", data: { total: 182, done: 2 } },
    { kind: "found", data: { n: 2 } },
  ]
  assert.deepEqual(latestProgress(events), { done: 2, total: 182 })
  assert.equal(latestProgress([]), null)
  assert.deepEqual(recentFinds(events).map((e) => e.data), [{ n: 2 }, {}])
})

test("hex codes and ink", () => {
  assert.equal(normaliseHex(" 00a3e0 "), "#00A3E0")
  assert.equal(normaliseHex("#12345"), null)
  assert.equal(inkOn("#FFFFFF"), "#000000")
  assert.equal(inkOn("#00205B"), "#FFFFFF")
  assert.equal(inkOn(undefined), "#000000")
})

test("kit island tones", () => {
  assert.equal(kitDotTone("ready"), "ready")
  assert.equal(kitDotTone("reading"), "working")
  assert.equal(kitDotTone("uploaded"), "working")
  assert.equal(kitDotTone("failed"), "failed")
  assert.equal(kitDotTone("missing"), "missing")
  assert.equal(kitDotTone(undefined), "missing")
})
