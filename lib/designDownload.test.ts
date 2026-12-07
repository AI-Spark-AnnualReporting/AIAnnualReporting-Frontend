/**
 * Self-check for the draft-download readiness rule. No framework — run it with:
 *   node lib/designDownload.test.ts
 *
 * It exists because a gap this misses prints as a plain page in a PDF the PM
 * then shares as "the design", and a gap it invents locks the download for good.
 */

import assert from "node:assert/strict"
import {
  designDownloadGaps, draftFilename, gapCountText, type DownloadSection,
} from "./designDownload.ts"

function section(code: string, over: Partial<DownloadSection> = {}): DownloadSection {
  return {
    section_code: code,
    title: code.toUpperCase(),
    order: 1,
    eligible: true,
    extracted: true,
    stale: false,
    design: { units: [{ index: 1, template_key: "editorial_alternating", landscape_template_key: null }] },
    ...over,
  }
}

// Everything designed in portrait: nothing stops the download.
assert.deepEqual(designDownloadGaps([section("ceo")], "statement", "classic", "portrait"), [])

// Cover and contents with no design are listed first, before the sections.
const front = designDownloadGaps([section("ceo")], null, null, "portrait")
assert.deepEqual(front.map((g) => g.reason), ["no_cover", "no_contents"])
assert.deepEqual(front[0].target, { kind: "cover" })

// Every section problem is listed at once, in rail order.
const all = designDownloadGaps(
  [
    section("b", { order: 2, design: { units: [{ index: 1, template_key: null, landscape_template_key: null }] } }),
    section("a", { order: 1, stale: true }),
    section("c", { order: 3, extracted: false, design: null }),
    section("d", { order: 4 }),
  ],
  "statement", "classic", "portrait", { d: "timeout" },
)
assert.deepEqual(all.map((g) => [g.label, g.reason]), [
  ["A", "changed"],
  ["B", "no_template"],
  ["C", "not_extracted"],
  ["D", "failed"],
])
assert.deepEqual(all[1].target, { kind: "section", code: "b", unit: 1 })

// Judged in the orientation the report prints: a portrait pick does not
// count for a landscape report.
const landscape = designDownloadGaps([section("ceo")], "lcover", "ltoc", "landscape")
assert.deepEqual(landscape.map((g) => g.reason), ["no_template"])
assert.deepEqual(
  designDownloadGaps(
    [section("ceo", { design: { units: [{ index: 1, template_key: null, landscape_template_key: "l_essay" }] } })],
    "lcover", "ltoc", "landscape",
  ),
  [],
)

// "Not laid out" sections and the report's own contents/cover rows never block.
assert.deepEqual(
  designDownloadGaps(
    [section("annex", { eligible: false, design: null }), section("toc", { design: null }), section("cover", { design: null })],
    "statement", "classic", "portrait",
  ),
  [],
)

// A retired pick (the removed Data tables page) is no pick at all.
assert.deepEqual(
  designDownloadGaps(
    [section("fin", { design: { units: [{ index: 1, template_key: "data_tables", landscape_template_key: null }] } })],
    "statement", "classic", "portrait",
  ).map((g) => g.reason),
  ["no_template"],
)

// Counts and file names.
assert.equal(gapCountText(1), "1 item")
assert.equal(gapCountText(4), "4 items")
assert.equal(draftFilename("Annual_Report_FY2025.pdf", false), "Annual_Report_FY2025_Draft.pdf")
assert.equal(draftFilename("Annual_Report_FY2025.idml", false), "Annual_Report_FY2025_Draft.idml")
assert.equal(draftFilename("Annual_Report_FY2025.pdf", true), "Annual_Report_FY2025.pdf")
assert.equal(draftFilename("report", false), "report_Draft")

console.log("designDownload: all checks passed")
