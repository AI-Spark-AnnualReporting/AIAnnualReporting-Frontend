/**
 * Self-check for the Design kit rows. Run: node --test --experimental-strip-types lib/kitMaterials.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  acceptList, bestSample, briefLine, fontChoiceLine, fontFamilies, fontNameKey, fontsLine, fontsTone, fontStyleWords,
  kitFileProblem, lacksLetters, lastYearLine, matchFonts, periodWords,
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
  assert.equal(briefLine("  \n ", 0), "What the report is for, and who reads it")
  assert.equal(briefLine("a ".repeat(80), 0).length <= 61, true)
  assert.equal(briefLine("", 1), "1 file added")
  assert.equal(reportLine({ sections: ["A"], messages: [], areas: [], word_count: 4570 }), "1 section · 4,570 words")
  assert.equal(reportLine({ sections: [], messages: [], areas: [] }), "From your approved report")
  assert.deepEqual([sizeWords(100), sizeWords(4.2 * 1024 * 1024), sizeWords(null)], ["1 KB", "4.2 MB", ""])
})

test("every typeface is offered once: the guideline's first, then the user's own", () => {
  const file = (id: string, family: string) => ({ id, ...font(family) })
  const faces = [{ family: "Manifa", role: "Headlines", sheets: [88], asset: "a" }, { family: " " }, { family: "Manifa" }, { family: "Ghawar" }]
  const families = fontFamilies(faces, [file("1", "Manifa"), file("2", "Comic Sans"), file("3", "Comic Sans"), { id: "4", font: null }])
  assert.deepEqual(families.map((f) => [f.name, f.files.map((x) => x.id)]), [["Manifa", ["1"]], ["Ghawar", []], ["Comic Sans", ["2", "3"]]])
  assert.deepEqual([families[0].use, families[0].sheet, families[2].use], ["Headlines", 88, undefined])
  assert.deepEqual(fontFamilies([], []), [])
})

test("a font without the report's letters is named; unknown is never blamed", () => {
  const file = (latin?: boolean, arabic?: boolean) => ({ font: { ...font("A").font, latin, arabic } })
  assert.equal(lacksLetters([file(true, false)], "arabic"), "Arabic")
  assert.equal(lacksLetters([file(true, false), file(false, true)], "arabic"), null)
  assert.equal(lacksLetters([file(false, true)], "english"), "Latin")
  assert.deepEqual([lacksLetters([file()], "arabic"), lacksLetters([], "arabic"), lacksLetters([file(true, false)], undefined)], [null, null, null])
})

test("the row says which fonts are chosen", () => {
  const at = { answered_at: "2026" }
  assert.equal(fontChoiceLine(undefined), null)
  assert.equal(fontChoiceLine({ headings: null, body: null }), null)
  assert.equal(fontChoiceLine({ headings: { ...at, text: "Manifa", kind: "font", family: "Manifa" }, body: { ...at, text: "You decide", kind: "decide" } }),
    "Headings: Manifa · Body: your design team decides")
  assert.equal(fontChoiceLine({ body: { ...at, text: "the light one", kind: "text" } }), "Body: the light one")
})

test("last year's report: the year in plain words", () => {
  assert.equal(periodWords("FY-2024"), "FY 2024")
  assert.equal(periodWords(" FY-2023 "), "FY 2023")
  assert.equal(periodWords("FY-unknown"), "Year not known")
  assert.equal(periodWords(null), "Year not known")
  assert.equal(periodWords(undefined), "Year not known")
})

test("last year's report: the row names the file, says when it's gone, and offers the uploaded ones", () => {
  assert.equal(lastYearLine({ file_name: "ar24.pdf" }, 3), "ar24.pdf")
  assert.equal(lastYearLine({ file_name: "ar24.pdf", missing: true }, 0), "Removed from your uploaded reports")
  assert.equal(lastYearLine(undefined, 1), "1 of your uploaded reports can be used")
  assert.equal(lastYearLine(undefined, 4), "4 of your uploaded reports can be used")
  assert.equal(lastYearLine(undefined, 0), "So this year can build on it, or break from it")
})
