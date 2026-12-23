/**
 * Self-check for the Design kit helpers. Run: node --test --experimental-strip-types lib/designKit.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  brandFileProblem, brandStateLine, clock, groupLogos, inkOn, islandHeadline, islandState, islandTallies,
  pagesSecondsLeft, readStartedAt, timeLeftWords, isWorking, kitDotTone, latestProgress, MAX_BRAND_BYTES, normaliseHex, pictureUrl, recentFinds,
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

test("island tallies count each thing once", () => {
  const f = (data: Record<string, unknown>) => ({ kind: "found", content: "", data })
  const t = islandTallies([
    f({ what: "colours", hex: ["#00a3e0", "84BD00", "nonsense"] }),
    f({ what: "colours", hex: ["#00A3E0"] }),
    f({ what: "typeface", family: "Ghawar" }), f({ what: "typeface", family: "ghawar" }),
    f({ what: "logo" }), f({ what: "logo" }), f({ what: "icons" }),
    f({ what: "device", name: "Energy burst" }), f({ what: "device", name: " " }),
    { kind: "progress", content: "Read p. 1", data: {} },
  ])
  assert.deepEqual(t, { colours: ["#00A3E0", "#84BD00"], typefaces: ["Ghawar"], logoPages: 2, iconSets: 1, elements: ["Energy burst"] })
  assert.deepEqual(islandTallies([]), { colours: [], typefaces: [], logoPages: 0, iconSets: 0, elements: [] })
})

test("time left waits for enough pages, then follows the recent pace", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString()
  const read = (done: number, s: number) => ({ kind: "progress", content: "", data: { done, total: 100 }, created_at: at(s) })
  assert.equal(pagesSecondsLeft([read(1, 0), read(5, 4)]), null)          // too few pages to judge
  assert.equal(pagesSecondsLeft([read(1, 0), read(21, 20)]), 79)          // 1 page/s, 79 to go
  const picture = { kind: "progress", content: "", data: { done: 50, total: 100, stage: "pictures" }, created_at: at(99) }
  assert.equal(pagesSecondsLeft([read(1, 0), read(21, 20), picture]), 79) // picture counts are not pages
  assert.equal(timeLeftWords(30), "under a minute")
  assert.equal(timeLeftWords(150), "about 3 min")
})

test("a leftover error line never shows while the read runs", () => {
  const ev = (kind: string, content: string, created_at?: string) => ({ kind, content, data: {}, created_at })
  const events = [ev("status", "Opening", "t1"), ev("error", "Something went wrong")]
  assert.equal(islandHeadline(events), "Opening")
  assert.equal(islandHeadline([]), "Starting to read…")
  assert.equal(readStartedAt(events), "t1")
  assert.equal(islandState([ev("error", "x", "t0")]).stage, "starting")
})

test("logos are grouped by flag, main first, and none is ever lost", () => {
  const logos = [
    { name: "Sister", group: "related" }, { name: "Mark", group: "main" }, { name: "Unclear", group: "" },
    { name: "Strange", group: "banner" }, { name: "No flag" }, { name: "Word", group: "main" },
  ]
  const groups = groupLogos(logos)
  assert.deepEqual(groups.map((g) => [g.key, g.logos.map((l) => l.name)]), [
    ["main", ["Mark", "Word"]], ["related", ["Sister"]], ["other", ["Unclear", "Strange", "No flag"]],
  ])
  assert.equal(groups.flatMap((g) => g.logos).length, logos.length)
})

test("a book read before flags, or with no logos, has no groups", () => {
  assert.deepEqual(groupLogos([{ name: "A" }, { name: "B", group: "" }]), [])
  assert.deepEqual(groupLogos([]), [])
  assert.deepEqual(groupLogos(undefined), [])
})

test("the small picture is shown when there is one, else the original", () => {
  const board = { urls: { a: "big-a", b: "big-b" }, thumbs: { a: "small-a" } }
  assert.deepEqual([pictureUrl(board, "a"), pictureUrl(board, "b"), pictureUrl(board, "c")], ["small-a", "big-b", undefined])
  assert.deepEqual([pictureUrl({ urls: { a: "big-a" } }, "a"), pictureUrl(undefined, "a"), pictureUrl(board, null)], ["big-a", undefined, undefined])
})
