/**
 * Self-check for the Design kit rows. Run: node --test --experimental-strip-types lib/kitMaterials.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  acceptList, bestSample, briefLine, fontNameKey, fontsLine, fontsTone, fontStyleWords, kitFileProblem, matchFonts,
  referencesLine, reportLine, sizeWords,
} from "./kitMaterials.ts"

const font = (family: string, weight = 400, italic = false) =>
  ({ font: { family, style: "", weight, italic, variable: false } })

test("files are refused in plain words before they are sent", () => {
  assert.equal(kitFileProblem("font", { name: "A.TTF", size: 5 }), null)
  assert.match(kitFileProblem("font", { name: "fonts.zip", size: 5 })!, /Unzip/)
  assert.match(kitFileProblem("font", { name: "noextension", size: 5 })!, /TTF/)
  assert.match(kitFileProblem("reference", { name: "logo.svg", size: 5 })!, /PNG/)
  assert.match(kitFileProblem("last_year_report", { name: "r.pdf", size: 0 })!, /empty/)
  assert.match(kitFileProblem("brief", { name: "b.docx", size: 21 * 1024 * 1024 })!, /20 MB/)
  assert.equal(acceptList("last_year_report"), ".pdf")
})

test("fonts find their typeface by name, longest name first, and none is lost", () => {
  const faces = [{ family: "ManifaPro2 Family" }, { family: "Manifa" }, { family: "Aramco Ghawar" }, { family: "" }]
  const files = [font("Manifa Pro 2"), font("Manifa"), font("Aramco Ghawar Light"), font("Comic Sans"), { font: null }]
  const { faces: matched, others } = matchFonts(faces, files)
  assert.deepEqual(matched.map((m) => m.files.length), [1, 1, 1, 0])
  assert.equal(matched[0].files[0], files[0])
  assert.deepEqual(others, [files[3], files[4]])
  assert.equal(fontNameKey("خط الشركة"), "خطالشركة")
  assert.deepEqual(matchFonts([], [files[0]]).others, [files[0]])
})

test("the sample letter uses the most regular upright file", () => {
  const files = [font("A", 700), font("A", 400, true), font("A", 300)]
  assert.equal(bestSample(files), files[2])
  assert.equal(bestSample([]), undefined)
  assert.equal(fontStyleWords(font("A", 650).font), "650")
  assert.equal(fontStyleWords(null), "")
})

test("closed rows say only what is true", () => {
  assert.equal(fontsLine(7, 0, 0), "7 in your guideline · files needed")
  assert.equal(fontsLine(7, 2, 5), "2 of 7 have files")
  assert.equal(fontsLine(0, 0, 0), "Add your font files")
  assert.deepEqual([fontsTone(0, 0), fontsTone(7, 0), fontsTone(7, 1)], ["missing", "part", "ready"])
  assert.equal(referencesLine(false, 0), "Add designs you like")
  assert.equal(referencesLine(true, 2), "From your guideline · 2 added by you")
  assert.equal(briefLine("  \n ", 0), "Say how the report should feel")
  assert.equal(briefLine("a ".repeat(80), 0).length <= 61, true)
  assert.equal(briefLine("", 1), "1 file added")
  assert.equal(reportLine({ sections: ["A"], messages: [], areas: [], word_count: 4570 }), "1 section · 4,570 words")
  assert.equal(reportLine({ sections: [], messages: [], areas: [] }), "From your approved report")
  assert.deepEqual([sizeWords(100), sizeWords(4.2 * 1024 * 1024), sizeWords(null)], ["1 KB", "4.2 MB", ""])
})
