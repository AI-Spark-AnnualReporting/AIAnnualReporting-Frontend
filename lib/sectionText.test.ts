/**
 * Self-check for the section-text helpers. No framework — run it with:
 *   node lib/sectionText.test.ts
 *
 * Pins the click toggle (only the card on screen toggles off, and only the
 * chosen one is unselected) and that blank or missing content never counts as
 * text, so an empty section says so instead of showing an empty box.
 */

import assert from "node:assert/strict"
import {
  cardClickAction, cardClickHint, countSectionText, hasSectionText, sectionTextSummary,
} from "./sectionText.ts"

// --- what a card click does -------------------------------------------------

// Nothing on screen (the text) and nothing chosen: any card is shown.
assert.equal(cardClickAction("stat_tiles", null, null), "preview")
// Another card is on screen: the clicked one is shown.
assert.equal(cardClickAction("stat_tiles", "photo_panel", null), "preview")
// The chosen card while ANOTHER is being looked at: shown again, NOT unselected.
assert.equal(cardClickAction("stat_tiles", "photo_panel", "stat_tiles"), "preview")
// The chosen card while it is on screen: unselected.
assert.equal(cardClickAction("stat_tiles", "stat_tiles", "stat_tiles"), "unselect")
// A card only being looked at, clicked again: stop looking.
assert.equal(cardClickAction("photo_panel", "photo_panel", "stat_tiles"), "stop_preview")
assert.equal(cardClickAction("photo_panel", "photo_panel", null), "stop_preview")
// The custom template behaves like any other card.
assert.equal(cardClickAction("custom", "custom", "custom"), "unselect")

// --- the tooltip -------------------------------------------------------------

assert.equal(cardClickHint("stat_tiles", "photo_panel", "stat_tiles"), undefined)
assert.match(cardClickHint("stat_tiles", "stat_tiles", "stat_tiles") ?? "", /unselect/)
assert.match(cardClickHint("photo_panel", "photo_panel", "stat_tiles") ?? "", /chosen template/)
assert.match(cardClickHint("photo_panel", "photo_panel", null) ?? "", /section's text/)

// --- counting the content ----------------------------------------------------

const full = {
  section_code: "chairman",
  narrative_blocks: [
    { kind: "heading" as const, text: "Overview" },
    { kind: "paragraph" as const, text: "The year closed ahead of plan." },
    { kind: "paragraph" as const, text: "   " },             // blank: not counted
    { kind: "paragraph" as const, text: "نما صافي الربح بنسبة ١٢٪." }, // Arabic counts like any text
  ],
  numeric_data: [
    { label: "Revenue", value_current: "SAR 4.1bn", value_prior: null, unit: null,
      period_current: null, period_prior: null },
    { label: " ", value_current: "", value_prior: null, unit: null,
      period_current: null, period_prior: null },              // blank: not counted
  ],
  tables: [
    { title: "Segments", columns: ["Segment", "2024"], rows: [["Retail", "1.2"]] },
    { title: null, columns: [], rows: [] },                     // empty: not counted
  ],
  pull_quotes: [{ text: "We delivered.", attribution: "Chairman" }, { text: "", attribution: null }],
  profiles: [{ name: "A. Person", role: "Chairman", bio: null }, { name: "  ", role: null, bio: null }],
}
assert.deepEqual(countSectionText(full), {
  headings: 1, paragraphs: 2, figures: 1, quotes: 1, tables: 1, people: 1,
})
assert.equal(
  sectionTextSummary(full),
  "1 subheading · 2 paragraphs · 1 figure · 1 quote · 1 table · 1 person",
)
assert.equal(hasSectionText(full), true)

// Old or partial extractions: missing lists, nulls and nothing at all.
assert.equal(hasSectionText(null), false)
assert.equal(hasSectionText(undefined), false)
assert.equal(hasSectionText({}), false)
assert.equal(hasSectionText({ narrative_blocks: [{ kind: "paragraph", text: " \n " }] }), false)
assert.equal(sectionTextSummary({}), "")
// Only a table is still something to design.
assert.equal(hasSectionText({ tables: [{ title: null, columns: ["A"], rows: [] }] }), true)
// Plurals.
assert.equal(
  sectionTextSummary({ pull_quotes: [{ text: "a", attribution: null }, { text: "b", attribution: null }] }),
  "2 quotes",
)

console.log("sectionText: all checks passed")
