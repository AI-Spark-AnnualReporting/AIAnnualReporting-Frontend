/**
 * Self-check for the AI designer's run (2026-12-16). No framework — run it with:
 *   node lib/digitalReportDesigner.test.ts
 *
 * Pins how stream events are read (bad ones dropped), how a run's checklist
 * and narration follow them, and which parts still pulse on the website.
 */

import assert from "node:assert/strict"

import {
  applyDesignerEvent, cleanAiDesign, pendingParts, readDesignerEvent, runProgressText, sameAiDesign, startRun, type DesignerEvent, isContinueRequest, partialDesign, unfinishedParts, unfinishedText,
} from "./digitalReportDesigner.ts"

const read = (name: string, payload: unknown) => readDesignerEvent(name, payload) as DesignerEvent

// ── Reading events ──────────────────────────────────────────────────────────
assert.deepEqual(read("narration", { text: "Setting the direction…" }), { event: "narration", text: "Setting the direction…" })
assert.equal(readDesignerEvent("narration", { text: "" }), null)
assert.deepEqual(read("plan", { parts: ["cover", "BAD PART", 7, "figures"], names: { cover: "Cover" } }),
  { event: "plan", parts: ["cover", "figures"], names: { cover: "Cover", figures: "figures" }, brief: "" })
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
  { look: ":root{}", parts: { cover: { css: "a{}" } }, summary: "", brief: "", pending: [] })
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

{
  // Fixes after the first real run (2026-12-16): the design keeps its brief and unfinished parts.
  const design = cleanAiDesign({ look: "", parts: { cover: { css: "a{}" } }, brief: "Navy", pending: ["text", "BAD part", "text"] })
  assert.deepEqual(design?.pending, ["text"])
  assert.equal(design?.brief, "Navy")
  assert.notEqual(cleanAiDesign({ look: "", parts: {}, brief: "Only the direction so far" }), null)
  assert.equal(cleanAiDesign({ look: " ", parts: {}, brief: " " }), null)
  assert.deepEqual(unfinishedParts(design), ["text"])
  assert.deepEqual(unfinishedParts(null), [])
  // A design from before 2026-12-16 (no brief, no pending): the parts it doesn't have are unfinished.
  const older = cleanAiDesign({ look: "", parts: { header: { css: "a{}" }, cover: { css: "b{}" } }, summary: "Cinematic." })
  assert.deepEqual(unfinishedParts(older), ["home", "opener", "text", "figures", "quotes", "tables", "people", "next",
    "footer", "artwork"])
  // A newer design that finished everything has nothing unfinished, whatever parts it holds.
  assert.deepEqual(unfinishedParts(cleanAiDesign({ look: "x", parts: {}, brief: "b", pending: [] })), [])
}
{
  // The events carry what a dropped run needs to be kept: the brief, the raw look, each part's design.
  const plan = read("plan", { parts: ["cover", "text"], names: {}, brief: "Calm navy" })
  assert.equal(plan?.event === "plan" && plan.brief, "Calm navy")
  const look = read("look", { style: ":root{--a:1}", look_css: ":root{--a:1}" })
  assert.equal(look?.event === "look" && look.lookCss, ":root{--a:1}")
  const done = read("part_done", { part: "cover", name: "Cover", piece: { css: ".c{}", junk: 1 } })
  assert.deepEqual(done?.event === "part_done" && done.piece, { css: ".c{}" })
  const finished = read("done", { ai_design: { look: "", parts: {}, brief: "b" }, pending: ["text", "Nope!"] })
  assert.deepEqual(finished?.event === "done" && finished.pending, ["text"])
}
{
  // A run that stopped part-way: what landed, on top of the design before it, with the rest unfinished.
  let run = startRun(9, "design", "")
  run = applyDesignerEvent(run, read("plan", { parts: ["cover", "text", "figures"], names: {}, brief: "Calm navy" }))
  run = applyDesignerEvent(run, read("look", { style: ":root{--x:1}", look_css: ":root{--x:1}" }))
  run = applyDesignerEvent(run, read("part_done", { part: "cover", name: "Cover", piece: { css: ".new{}" } }))
  const before = { look: ":root{--old:1}", parts: { people: { css: ".p{}" } }, summary: "Old", brief: "", pending: ["people"] }
  const partial = partialDesign(run, before)
  assert.equal(partial?.look, ":root{--x:1}")
  assert.deepEqual(Object.keys(partial?.parts ?? {}).sort(), ["cover", "people"])
  assert.equal(partial?.brief, "Calm navy")
  assert.deepEqual(partial?.pending, ["text", "figures", "people"])
  // Nothing landed and no direction yet: nothing to keep.
  assert.equal(partialDesign(startRun(10, "design", ""), null), null)
  // A run that picked up again keeps the parts it already finished on its checklist.
  run = applyDesignerEvent(run, read("plan", { parts: ["text", "figures"], names: {}, brief: "Calm navy" }))
  assert.deepEqual(run.parts.map((part) => `${part.part}:${part.status}`), ["cover:done", "text:waiting", "figures:waiting"])
  assert.equal(run.lookCss, ":root{--x:1}")
}
{
  // "continue" and friends (short), not a real change request.
  for (const text of ["continue", "Please continue", "please continue.", "carry on", "keep going", "finish the rest",
                      "Finish it", "try again", "ok, continue", "resume", "go on please"]) {
    assert.equal(isContinueRequest(text), true, text)
  }
  for (const text of ["continue with a darker cover", "make it bolder", "don't continue", "", "the rest of the cover in red"]) {
    assert.equal(isContinueRequest(text), false, text)
  }
  assert.equal(unfinishedText(0), "")
  assert.match(unfinishedText(1), /^1 part isn't finished yet: it keeps/)
  assert.match(unfinishedText(3), /^3 parts aren't finished yet: they keep/)
}

console.log("digitalReportDesigner: all checks passed")
