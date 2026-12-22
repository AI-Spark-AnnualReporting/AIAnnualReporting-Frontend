/**
 * Self-check for the Design kit helpers. Run: node --test --experimental-strip-types lib/designKit.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  brandFileProblem, brandStateLine, clock, inkOn, islandState, isWorking, kitDotTone, latestProgress, MAX_BRAND_BYTES, normaliseHex, recentFinds,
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

test("island stages from events", () => {
  const ev = (kind: string, content: string, data: Record<string, unknown> = {}, created_at = "t") =>
    ({ kind, content, data, created_at })
  assert.equal(islandState([]).stage, "starting")
  assert.deepEqual(islandState([ev("status", "Opening", { total: 10, done: 0 }), ev("progress", "Read p. 1", { total: 10, done: 1 })]),
    { stage: "reading", done: 1, total: 10, since: "t" })
  const pictures = islandState([ev("progress", "Read p. 10", { total: 10, done: 10 }),
    ev("status", "Cutting out the logos", { total: 10, done: 10 }, "t2"),
    ev("progress", "Cut out the pictures from 4 of 10 sheets", { total: 10, done: 4, stage: "pictures" })])
  assert.deepEqual(pictures, { stage: "pictures", done: 4, total: 10, since: "t2" })
  const merging = islandState([ev("status", "Putting it all together — this last step takes 2–3 minutes", { total: 10, done: 10 }, "t3")])
  assert.equal(merging.stage, "merging")
  assert.equal(merging.since, "t3")
  assert.equal(clock(65), "1:05")
  assert.equal(clock(-3), "0:00")
})
