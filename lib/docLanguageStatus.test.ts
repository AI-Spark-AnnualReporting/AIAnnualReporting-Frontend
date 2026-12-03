/**
 * Self-check for the department upload language notes. No framework — run it with:
 *   node lib/docLanguageStatus.test.ts
 */

import assert from "node:assert/strict"
import {
  docLanguageKind,
  documentOtherLanguageNote,
  fileRowLanguageText,
} from "./docLanguageStatus.ts"

// Every detected value on an Arabic cycle.
assert.equal(docLanguageKind("arabic", "arabic"), "same")
assert.equal(docLanguageKind("english", "arabic"), "other")
assert.equal(docLanguageKind("ambiguous", "arabic"), "mixed")
assert.equal(docLanguageKind("unknown", "arabic"), "same")

// …and on an English cycle.
assert.equal(docLanguageKind("english", "english"), "same")
assert.equal(docLanguageKind("arabic", "english"), "other")
assert.equal(docLanguageKind("ambiguous", "english"), "mixed")
assert.equal(docLanguageKind("unknown", "english"), "same")

// Missing, empty, junk or oddly-cased values never raise and never show a note by mistake.
assert.equal(docLanguageKind(undefined, "arabic"), "same")
assert.equal(docLanguageKind(null, "arabic"), "same")
assert.equal(docLanguageKind("", "arabic"), "same")
assert.equal(docLanguageKind("   ", "arabic"), "same")
assert.equal(docLanguageKind("<script>alert(1)</script>", "arabic"), "same")
assert.equal(docLanguageKind(" ENGLISH ", "arabic"), "other")

// No note when every file is in the cycle language (or there are no files).
assert.equal(documentOtherLanguageNote("arabic", []), null)
assert.equal(documentOtherLanguageNote("arabic", ["same", "same"]), null)

// One file in the other language, both directions.
assert.equal(
  documentOtherLanguageNote("arabic", ["same", "other"]),
  "This file is in English — answers will be written in Arabic. Please check the answers before you submit.",
)
assert.equal(
  documentOtherLanguageNote("english", ["other"]),
  "This file is in Arabic — answers will be written in English. Please check the answers before you submit.",
)

// One file with both languages.
assert.equal(
  documentOtherLanguageNote("arabic", ["mixed"]),
  "This file has both English and Arabic — answers will be written in Arabic. Please check the answers before you submit.",
)

// Two or more flagged files use the plural wording.
assert.equal(
  documentOtherLanguageNote("arabic", ["other", "mixed", "same"]),
  "2 files are not only in Arabic — answers will still be written in Arabic. Please check the answers before you submit.",
)
assert.equal(
  documentOtherLanguageNote("english", ["other", "other", "other"]),
  "3 files are not only in English — answers will still be written in English. Please check the answers before you submit.",
)

// Row text for each kind.
assert.equal(fileRowLanguageText("same", "arabic"), null)
assert.equal(fileRowLanguageText("other", "arabic"), "English — answers in Arabic")
assert.equal(fileRowLanguageText("other", "english"), "Arabic — answers in English")
assert.equal(fileRowLanguageText("mixed", "arabic"), "English + Arabic — answers in Arabic")
assert.equal(fileRowLanguageText("mixed", "english"), "English + Arabic — answers in English")

console.log("docLanguageStatus: all checks passed")
