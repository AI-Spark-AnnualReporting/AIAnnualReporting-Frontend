/**
 * Self-check for the AI designer's run (2026-12-16). No framework — run it with:
 *   node lib/digitalReportDesigner.test.ts
 *
 * Pins how stream events are read (bad ones dropped), how a run's checklist
 * and narration follow them, and which parts still pulse on the website.
 */

import assert from "node:assert/strict"

import {
  applyDesignerEvent, cleanAiDesign, pendingParts, readDesignerEvent, runProgressText, sameAiDesign, startRun,
  type DesignerEvent,
} from "./digitalReportDesigner.ts"

const read = (name: string, payload: unknown) => readDesignerEvent(name, payload) as DesignerEvent

// ── Reading events ──────────────────────────────────────────────────────────
assert.deepEqual(read("narration", { text: "Setting the direction…" }), { event: "narration", text: "Setting the direction…" })
assert.equal(readDesignerEvent("narration", { text: "" }), null)
assert.deepEqual(read("plan", { parts: ["cover", "BAD PART", 7, "figures"], names: { cover: "Cover" } }),
  { event: "plan", parts: ["cover", "figures"], names: { cover: "Cover", figures: "figures" } })
assert.deepEqual(read("part_started", { part: "cover", name: "Cover" }), { event: "part_started", part: "cover", name: "Cover" })
assert.equal(readDesignerEvent("part_started", { part: "<script>" }), null)
const done = read("part_done", { part: "cover", name: "Cover", note: "A bold split cover.",
  live: { style: "x{}", script: "", fragments: [{ key: "cover", html: "<section></section>" }, { key: 7, html: "x" }] } })
assert.equal(done.event, "part_done")
if (done.event === "part_done") assert.deepEqual(done.live.fragments, [{ key: "cover", html: "<section></section>" }])
assert.deepEqual(read("part_failed", { part: "tables" }),
  { event: "part_failed", part: "tables", name: "tables", reason: "It didn't pass the checks." })
assert.equal(read("error", {}).event, "error")
assert.deepEqual(read("end", {}), { event: "end" })
assert.equal(readDesignerEvent("navigate", { url: "x" }), null)

// ── An AI design is checked: text only, known part names, empty = none ─────
assert.equal(cleanAiDesign(null), null)
assert.equal(cleanAiDesign({ look: "", parts: {} }), null)
assert.deepEqual(cleanAiDesign({ look: ":root{}", parts: { cover: { css: "a{}", js: 7, html: "" }, "Bad Name": { css: "x" } } }),
  { look: ":root{}", parts: { cover: { css: "a{}" } }, summary: "" })
assert.equal(sameAiDesign(cleanAiDesign({ look: "a" }), cleanAiDesign({ look: "a", summary: "different words" })), true)
assert.equal(sameAiDesign(cleanAiDesign({ look: "a" }), cleanAiDesign({ look: "b" })), false)
assert.equal(sameAiDesign(null, undefined), true)

// ── A run follows its events ────────────────────────────────────────────────
{
  let run = startRun(1, "design", "")
  run = applyDesignerEvent(run, read("plan", { parts: ["cover", "figures", "tables"], names: { cover: "Cover", figures: "Figures", tables: "Tables" } }))
  assert.deepEqual(pendingParts(run), ["cover", "figures", "tables"])
  assert.equal(runProgressText(run), "0 of 3 parts")
  run = applyDesignerEvent(run, read("part_started", { part: "cover", name: "Cover" }))
  run = applyDesignerEvent(run, read("part_done", { part: "cover", name: "Cover", note: "Bold." }))
  run = applyDesignerEvent(run, read("part_failed", { part: "tables", name: "Tables", reason: "a number was hidden" }))
  assert.deepEqual(pendingParts(run), ["figures"])
  assert.equal(runProgressText(run), "2 of 3 parts")
  assert.deepEqual(run.parts.map((part) => part.status), ["done", "waiting", "failed"])
  for (let index = 0; index < 12; index += 1) run = applyDesignerEvent(run, read("narration", { text: `line ${index}` }))
  assert.equal(run.narration.length, 8)                                       // only the newest lines
  run = applyDesignerEvent(run, read("done", { ai_design: { look: ":root{}", parts: {} }, summary: "Calm and editorial." }))
  assert.equal(run.status, "done")
  assert.equal(run.summary, "Calm and editorial.")
  assert.deepEqual(pendingParts(run), [])                                     // a finished run pulses nothing
  // A finished run doesn't change any more.
  assert.equal(applyDesignerEvent(run, read("error", { message: "late" })), run)
}
{
  // An error ends the run; a "done" without a design is a failure too.
  const failed = applyDesignerEvent(startRun(2, "change", "bolder"), read("error", { message: "No credits." }))
  assert.equal(failed.status, "failed")
  assert.equal(failed.error, "No credits.")
  const empty = applyDesignerEvent(startRun(3, "design", ""), read("done", { ai_design: null }))
  assert.equal(empty.status, "failed")
  // A part event before the plan still lands on the checklist.
  const early = applyDesignerEvent(startRun(4, "design", ""), read("part_started", { part: "cover", name: "Cover" }))
  assert.deepEqual(early.parts, [{ part: "cover", name: "Cover", status: "working", note: "" }])
}

console.log("digitalReportDesigner: all checks passed")
