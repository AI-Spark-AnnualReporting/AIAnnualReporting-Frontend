/**
 * Self-check for the "Apply to all" helpers. No framework — run it with:
 *   node lib/applyToAll.test.ts
 *
 * Pins which sections start unticked (financial by name or mostly tables, but
 * never a chairman's statement), which can't be ticked at all, the time
 * estimate, and what the banner, rail and toasts say.
 */

import assert from "node:assert/strict"
import type { ApplyAllStatus, DesignSection } from "./api/createDesign.ts"
import type { SectionBlocks } from "./api/sectionBlocks.ts"
import {
  applyCandidates, badgeText, estimateText, finishedCount, finishedText, hasFinancialName,
  isBeingFitted, isFinancialSection, isMostlyTables, isRunning, runningText, sectionApplyState,
  targetProblem, tickedCodes, undoText,
} from "./applyToAll.ts"

const PROSE = "The year closed ahead of plan, with every region growing and margins holding firm."

function blocks(paragraphs: number, tables: number, rows = 3): SectionBlocks {
  return {
    narrative_blocks: Array.from({ length: paragraphs }, () => ({ kind: "paragraph", text: PROSE })),
    numeric_data: [],
    tables: Array.from({ length: tables }, () => ({
      title: "Table",
      columns: ["Item", "2025", "2024"],
      rows: Array.from({ length: rows }, () => ["Revenue from contracts", "4,100", "3,900"]),
    })),
    pull_quotes: [],
  } as unknown as SectionBlocks
}

function section(code: string, title: string, extra: Partial<DesignSection> = {},
  content: SectionBlocks = blocks(6, 0)): DesignSection {
  return {
    section_code: code, title, order: 1, eligible: true, ineligible_reason: null,
    extracted: true, stale: false, plan: null,
    design: { v: 3, source: { sha256: "x", chars: 1, extracted_at: "", model: "", language: "english" },
      plan: null, units: [{ index: 1, total: 1, title, chars: 1, body_sha256: "b", blocks: content,
        options: [], template_key: null, chosen_at: null }] },
    ...extra,
  } as DesignSection
}

// --- financial by name -----------------------------------------------------------

for (const [code, title] of [
  ["financial_statements", "Financial Statements"],
  ["notes_statements", "Notes to the financial statements"],
  ["auditor_report", "Independent Auditor's Report"],
  ["consolidated_statement_of_cash_flows", "Consolidated statement of cash flows"],
  ["financial_highlights", "Financial highlights"],
  ["five_year_summary", "Five-year summary"],
  ["sukuk_terms", "Sukuk terms"],
  ["x", "Statement of Changes in Shareholder's Equity"],
  ["x", "Zakat and income tax"],
  ["x", "القوائم المالية الموحدة"],
  ["x", "تقرير مراجع الحسابات المستقل"],
]) {
  assert.equal(hasFinancialName(code, title), true, `${code} / ${title} is financial`)
}

for (const [code, title] of [
  ["chairman_statement", "Chairman's Statement"],
  ["ceo_letter", "A statement from our CEO"],
  ["risk_management", "Risk management"],
  ["governance_report", "Corporate governance"],
  ["our_people", "Our people"],
  ["x", "كلمة رئيس مجلس الإدارة"],
  ["", ""],
]) {
  assert.equal(hasFinancialName(code, title), false, `${code} / ${title} is NOT financial`)
}
// Odd input never throws.
assert.equal(hasFinancialName(undefined as unknown as string, null as unknown as string), false)

// --- mostly tables ------------------------------------------------------------------

assert.equal(isMostlyTables(blocks(6, 0)), false, "prose only")
assert.equal(isMostlyTables(blocks(1, 1)), true, "one paragraph and a table")
assert.equal(isMostlyTables(blocks(6, 1, 2)), false, "lots of prose, a small table")
assert.equal(isMostlyTables(blocks(3, 4, 40)), true, "more table text than prose")
assert.equal(isMostlyTables(null), false)
assert.equal(isMostlyTables({ tables: [{ columns: [], rows: [] }] } as unknown as SectionBlocks), false,
  "an empty table does not print, so it does not count")
// A heading is not prose.
assert.equal(isMostlyTables({
  narrative_blocks: [{ kind: "heading", text: "A" }, { kind: "heading", text: "B" },
    { kind: "heading", text: "C" }, { kind: "paragraph", text: PROSE }],
  tables: blocks(0, 1).tables,
} as unknown as SectionBlocks), true)

assert.equal(isFinancialSection(section("property", "Property and equipment", {}, blocks(1, 2))), true,
  "an oddly named schedule is caught by its tables")
assert.equal(isFinancialSection(section("chairman_statement", "Chairman's Statement")), false)

// --- the popup's rows ------------------------------------------------------------------

assert.equal(targetProblem(section("a", "A")), null)
assert.match(targetProblem(section("a", "A", { eligible: false }))!, /Can't have/)
assert.match(targetProblem(section("a", "A", { extracted: false }))!, /open it once/)
assert.match(targetProblem(section("a", "A", { stale: true }))!, /re-extract/)
assert.match(targetProblem(section("a", "A", { design: null }))!, /No page/)

const rows = applyCandidates([
  section("about", "About the company", { order: 1 }),
  section("fin", "Financial statements", { order: 4 }, blocks(1, 3)),
  section("chair", "Chairman's statement", { order: 2 }),
  section("risk", "Risk", { order: 3, stale: true }),
  section("toc", "Table of contents", { order: 0 }),
], "about", (s) => s.section_code === "toc")
assert.deepEqual(rows.map((r) => r.code), ["chair", "risk", "fin"], "report order, no source, no toc")
assert.deepEqual(rows.map((r) => r.ticked), [true, false, false])
assert.equal(rows[2].financial, true)
assert.equal(rows[1].problem !== null, true)
// A section that can't take it is never sent, even if its tick is set.
assert.deepEqual(tickedCodes(rows, { chair: true, risk: true, fin: true }), ["chair", "fin"])
assert.deepEqual(tickedCodes(rows, {}), [])

// --- time ----------------------------------------------------------------------------

assert.equal(estimateText(0), "")
assert.equal(estimateText(1), "about 2–4 minutes")
assert.equal(estimateText(4), "about 2–4 minutes")
assert.equal(estimateText(17), "about 10–20 minutes")

// --- the run --------------------------------------------------------------------------

const running: ApplyAllStatus = {
  status: "running", run_id: "r", source_title: "About the company", total: 12,
  counts: { waiting: 4, working: 2, done: 4, needs_look: 1, failed: 1, stopped: 0 },
  sections: { risk: { state: "working", message: "" }, chair: { state: "done", message: "" } },
}
assert.equal(isRunning(running), true)
assert.equal(isRunning({ status: "done" }), false)
assert.equal(isRunning(null), false)
assert.equal(sectionApplyState(running, "risk"), "working")
assert.equal(sectionApplyState(running, "nope"), null)
assert.equal(sectionApplyState(undefined, "risk"), null)
assert.equal(isBeingFitted("waiting"), true)
assert.equal(isBeingFitted("working"), true)
assert.equal(isBeingFitted("done"), false)
assert.equal(isBeingFitted(null), false)
assert.equal(finishedCount(running), 6)
assert.equal(runningText(running),
  "Fitting the design from “About the company” to 12 sections — 5 done, 1 needs a look, 1 not changed, 6 to go.")
assert.equal(runningText({ ...running, stop_requested: true }),
  "Stopping: finishing the 2 sections already being fitted.")
assert.equal(runningText({ ...running, stop_requested: true, counts: { ...running.counts, working: 0 } }),
  "Stopping: no new sections will start.")

const done: ApplyAllStatus = { ...running, status: "done",
  counts: { waiting: 0, working: 0, done: 10, needs_look: 1, failed: 1, stopped: 0 } }
assert.equal(finishedText(done), "Design applied to 11 of 12 sections. 1 needs a look, 1 kept its old page.")
assert.equal(finishedText({ ...done, counts: { waiting: 0, working: 0, done: 12, needs_look: 0, failed: 0, stopped: 0 } }),
  "Design applied to all 12 sections.")
// Undone sections no longer count as applied, and the line says so.
assert.equal(finishedText({ ...done, counts: { waiting: 0, working: 0, done: 0, needs_look: 0, failed: 0, stopped: 0, undone: 12 } }),
  "Design applied to 0 of 12 sections. 12 undone.")
assert.equal(finishedCount({ ...done, counts: { done: 2, undone: 3 } }), 5)
assert.equal(finishedText({ ...done, status: "stopped",
  counts: { waiting: 0, working: 0, done: 3, needs_look: 0, failed: 0, stopped: 9 } }),
  "Stopped: 3 of 12 sections got the design.")

assert.equal(badgeText("working"), "Fitting…")
assert.equal(badgeText("needs_look"), "Needs a look")
assert.equal(badgeText("stopped"), null)
assert.equal(badgeText(null), null)

assert.equal(undoText(3, [], {}), "Undone on 3 sections.")
assert.equal(undoText(0, [], {}), "Nothing to undo.")
assert.equal(undoText(1, [{ section_code: "risk", reason: "x" }], { risk: "Risk management" }),
  "Undone on 1 section. Left as they are (changed after): Risk management.")
assert.equal(undoText(0, ["a", "b", "c", "d", "e"].map((c) => ({ section_code: c, reason: "" })), {}),
  "Nothing to undo. Left as they are (changed after): a, b, c and 2 more.")

console.log("applyToAll: all checks passed")
