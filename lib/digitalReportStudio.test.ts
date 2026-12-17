/**
 * Self-check for the design studio's rules. No framework — run it with:
 *   node lib/digitalReportStudio.test.ts
 *
 * Pins the selection (what a picked piece is called, which options it gets),
 * the typed request's limits, the change and summary chips, the four
 * questions, and Undo.
 */

import assert from "node:assert/strict"

import type { DesignCatalogue, SceneInfo, SiteDesign } from "./api/digitalReport.ts"
import {
  MAX_MESSAGE_CHARS, MAX_UNDO, TOPIC_GROUPS, answerName, groupOfPart, shownGroupLabel, changeText, closestDirection, counterText,
  designDifferences, designSummary, matchingDirection, partsDiffering, styleName,
  isTyping, isUndoKey, messageProblem, nextQuestion, optionName, partsForTarget, placeholderFor, pushUndo,
  questionProgress, siteWideNote, targetFrom, targetTitle, tidyMessage,
  canSwitchInstantly, instantSwitches, isInstantOption, previewedDesign, shownDesign,
} from "./digitalReportStudio.ts"

const DEFAULTS: SiteDesign = {
  fonts: "brand", headings: "strong", titles: "normal", reading: "standard", colour: "rich", palette: "brand",
  surface: "plain", shape: "soft", depth: "soft", spacing: "balanced", width: "standard", accent: "none",
  kickers: "plain", buttons: "pill", home: "classic", contents: "cards", layout: "centred", sections: "rule",
  cover: "statement", opener: "number", header: "clear", navigation: "floating", next: "big", dividers: "none",
  footer: "full", motion: "lively", figures: "cards", tables: "lined", charts: "standard",
}
const SWISS: SiteDesign = {
  ...DEFAULTS, fonts: "technical", titles: "caps", colour: "light", shape: "sharp", accent: "index", home: "index",
  contents: "list", layout: "editorial", cover: "year", opener: "quiet", navigation: "index", motion: "calm",
  figures: "ledger", tables: "minimal",
}

const CATALOGUE: DesignCatalogue = {
  templates: [],
  defaults: DEFAULTS,
  directions: [{ key: "swiss", name: "Swiss precise", line: "Grid-sharp", design: SWISS }],
  parts: [
    { key: "fonts", name: "Fonts", about: "Typefaces.", options: [
      { key: "brand", name: "Brand", line: "" }, { key: "classic", name: "Classic", line: "" }] },
    { key: "shape", name: "Shape", about: "Corners.", options: [
      { key: "soft", name: "Soft", line: "" }, { key: "sharp", name: "Sharp", line: "" }] },
    { key: "opener", name: "Chapter openers", about: "", piece: "opener", options: [
      { key: "number", name: "Number", line: "" }, { key: "quiet", name: "Quiet", line: "" }] },
    { key: "navigation", name: "Navigation", about: "", piece: "navigation", options: [
      { key: "floating", name: "Floating", line: "" }] },
  ],
  brief_questions: [
    { key: "feel", question: "How should the report feel?", answers: [{ key: "calm", name: "Calm and trustworthy", line: "" }] },
    { key: "colour", question: "Light or dark?", answers: [{ key: "dark", name: "Dark", line: "" }] },
  ],
}

const SCENES: Record<string, SceneInfo> = {
  "aGk.0": { type: "figures", variant: "cards", variants: ["cards", "spotlight"], label: "6 figures", section: "Highlights",
             page: "Our year", can_move_up: false, can_move_down: true, fixed_order: false },
  "aGk.1": { type: "table", variant: "table", variants: ["table"], label: "Table", section: "",
             page: "Our year", can_move_up: true, can_move_down: false, fixed_order: false },
  "aGk.2": { type: "table", variant: "chart", variants: ["table", "chart"], label: "Chart", section: "",
             page: "Our year", can_move_up: true, can_move_down: false, fixed_order: false },
}

// ── Targets ─────────────────────────────────────────────────────────────────

assert.deepEqual(targetFrom("scene:aGk.0"), { value: "scene:aGk.0", kind: "scene", sceneId: "aGk.0", piece: null })
assert.deepEqual(targetFrom("part:opener:page-2"), { value: "part:opener:page-2", kind: "piece", sceneId: null, piece: "opener" })
for (const junk of [null, undefined, "", "scene:", "part:spaceship", "cover", "javascript:alert(1)"]) {
  assert.equal(targetFrom(junk), null, `expected null for ${String(junk)}`)
}

assert.equal(targetTitle(targetFrom("scene:aGk.0")!, SCENES), "Figures · Highlights")
assert.equal(targetTitle(targetFrom("scene:aGk.1")!, SCENES), "Table")
assert.equal(targetTitle(targetFrom("scene:gone.9")!, SCENES), "Selected block")
assert.equal(targetTitle(targetFrom("part:cover")!, SCENES), "Cover")
assert.equal(targetTitle(targetFrom("part:opener:p-1")!, SCENES), "Chapter openers")

// The options a piece gets, most relevant first.
assert.deepEqual(partsForTarget(targetFrom("part:cover"), SCENES), ["cover", "headings"])
assert.deepEqual(partsForTarget(targetFrom("part:navigation"), SCENES), ["header", "navigation"])
assert.deepEqual(partsForTarget(targetFrom("part:next"), SCENES), ["next", "dividers"])
assert.deepEqual(partsForTarget(targetFrom("part:glance"), SCENES), ["home", "figures"])
assert.deepEqual(partsForTarget(targetFrom("part:contents"), SCENES), ["contents", "home"])
assert.equal(targetTitle(targetFrom("part:contents")!, SCENES), "Chapter list")
assert.deepEqual(partsForTarget(targetFrom("scene:aGk.0"), SCENES), ["figures"])
assert.deepEqual(partsForTarget(targetFrom("scene:aGk.1"), SCENES), ["tables"])
assert.deepEqual(partsForTarget(targetFrom("scene:aGk.2"), SCENES), ["charts", "tables"])
assert.deepEqual(partsForTarget(targetFrom("scene:gone.9"), SCENES), [])
assert.deepEqual(partsForTarget(null, SCENES), [])

// A piece's change is always site-wide, and says so.
assert.match(siteWideNote(CATALOGUE.parts[2]), /every chapter opener/)
assert.match(siteWideNote(CATALOGUE.parts[1]), /whole website/)

// The text box's hint follows the selection.
assert.equal(placeholderFor(null, SCENES), "Ask for a change, e.g. calmer colours")
assert.equal(placeholderFor(targetFrom("scene:aGk.0"), SCENES), "Ask about this figures…")
assert.equal(placeholderFor(targetFrom("part:cover"), SCENES), "Ask about the cover…")

// ── The typed request ───────────────────────────────────────────────────────

assert.equal(tidyMessage("  make it\n\n darker  "), "make it darker")
assert.equal(messageProblem(""), "Type what you would like to change.")
assert.equal(messageProblem("   \n\t "), "Type what you would like to change.")
assert.equal(messageProblem("x".repeat(MAX_MESSAGE_CHARS)), null)
assert.match(messageProblem("x".repeat(MAX_MESSAGE_CHARS + 1)) ?? "", /600 characters/)
// Extra spaces don't count against the limit (the server tidies them too).
assert.equal(messageProblem(`${"x".repeat(100)}          ${"y".repeat(99)}`), null)
assert.equal(messageProblem("ألوان أهدأ"), null)
assert.equal(counterText("short"), null)
assert.equal(counterText("x".repeat(149)), null)
assert.equal(counterText("x".repeat(450)), "450 / 600")
assert.equal(counterText("x".repeat(630)), "630 / 600")

// ── Words ───────────────────────────────────────────────────────────────────

assert.equal(optionName(CATALOGUE, "shape", "sharp"), "Sharp")
assert.equal(optionName(CATALOGUE, "shape", "hexagon"), "hexagon")
assert.equal(optionName(null, "shape", "sharp"), "sharp")
assert.equal(changeText(CATALOGUE, { kind: "design", part: "shape", option: "sharp" }, SCENES), "Shape → Sharp")
assert.equal(changeText(CATALOGUE, { kind: "block", block: "aGk.0", action: "look", look: "spotlight" }, SCENES),
  "Figures → Spotlight")
assert.equal(changeText(CATALOGUE, { kind: "block", block: "aGk.0", action: "move", direction: "down" }, SCENES),
  "Figures moved down")
assert.equal(changeText(CATALOGUE, { kind: "block", block: "gone", action: "move", direction: "up" }, SCENES),
  "Block moved up")

assert.deepEqual(designSummary(CATALOGUE, DEFAULTS), ["Style: The standard design"])
assert.deepEqual(designSummary(CATALOGUE, { ...DEFAULTS, fonts: "classic", shape: "sharp" }),
  ["Style: Your own style", "Fonts: Classic", "Shape: Sharp"])
assert.deepEqual(designSummary(null, DEFAULTS), [])

// ── Style directions ────────────────────────────────────────────────────────

assert.equal(styleName(CATALOGUE, SWISS), "Swiss precise")
assert.equal(matchingDirection(CATALOGUE, SWISS), "swiss")
// A few parts changed: still "based on" the style, and the chips say what changed.
assert.equal(styleName(CATALOGUE, { ...SWISS, shape: "soft", colour: "dark" }), "Swiss precise, adjusted")
assert.equal(matchingDirection(CATALOGUE, { ...SWISS, shape: "soft" }), null)
assert.deepEqual(designSummary(CATALOGUE, { ...SWISS, shape: "soft" }), ["Style: Swiss precise, adjusted", "Shape: Soft"])
// Too far from every style: the PM's own.
assert.equal(closestDirection(CATALOGUE, { ...DEFAULTS, fonts: "classic" }), null)
assert.equal(styleName(CATALOGUE, DEFAULTS), "The standard design")
assert.equal(styleName(null, DEFAULTS), "")
assert.equal(partsDiffering(SWISS, SWISS), 0)
assert.equal(closestDirection({ ...CATALOGUE, directions: [] }, SWISS), null)

// Every part is in exactly one topic group.
{
  const grouped = TOPIC_GROUPS.flatMap((group) => group.parts)
  assert.equal(grouped.length, 29)
  assert.equal(new Set(grouped).size, 29)
  assert.deepEqual(TOPIC_GROUPS.map((group) => group.label), ["Look", "Colour", "Pages", "Navigation", "Details"])
}

// The topic row shows one group: the PM's pick, or the group of a topic opened since.
assert.equal(groupOfPart("palette"), "Colour")
assert.equal(groupOfPart("charts"), "Details")
assert.equal(shownGroupLabel(null, null), "Look")
assert.equal(shownGroupLabel(null, "footer"), "Pages")
assert.equal(shownGroupLabel({ label: "Details", openPart: null }, null), "Details")
assert.equal(shownGroupLabel({ label: "Details", openPart: "fonts" }, "fonts"), "Details")
assert.equal(shownGroupLabel({ label: "Details", openPart: "fonts" }, "surface"), "Colour")
assert.equal(shownGroupLabel({ label: "Navigation", openPart: "fonts" }, null), "Navigation")

assert.deepEqual(designDifferences(DEFAULTS, { ...DEFAULTS, shape: "sharp" }), [{ part: "shape", option: "sharp" }])
assert.deepEqual(designDifferences(DEFAULTS, DEFAULTS), [])
assert.equal(designDifferences(null, DEFAULTS).length, 29)
assert.deepEqual(designDifferences(DEFAULTS, null), [])

// ── The four questions ──────────────────────────────────────────────────────

assert.equal(nextQuestion(CATALOGUE, {})?.key, "feel")
assert.equal(nextQuestion(CATALOGUE, { feel: "calm" })?.key, "colour")
assert.equal(nextQuestion(CATALOGUE, { feel: "calm", colour: "dark" }), null)
assert.equal(nextQuestion(null, {}), null)
assert.equal(questionProgress(CATALOGUE, {}), "Question 1 of 2")
assert.equal(questionProgress(CATALOGUE, { feel: "calm" }), "Question 2 of 2")
assert.equal(answerName(CATALOGUE, "feel", "calm"), "Calm and trustworthy")
assert.equal(answerName(CATALOGUE, "feel", "angry"), "angry")

// ── Undo ────────────────────────────────────────────────────────────────────

{
  let stack = pushUndo([], { id: 1, label: "Shape → Sharp", design: DEFAULTS, layout: null })
  assert.equal(stack.length, 1)
  for (let index = 0; index < MAX_UNDO + 5; index += 1) {
    stack = pushUndo(stack, { id: index + 2, label: `change ${index}`, design: DEFAULTS, layout: null })
  }
  assert.equal(stack.length, MAX_UNDO)
  assert.equal(stack[stack.length - 1].label, `change ${MAX_UNDO + 4}`)   // newest kept
}

assert.equal(isUndoKey({ key: "z", metaKey: true, ctrlKey: false, shiftKey: false }), true)
assert.equal(isUndoKey({ key: "Z", metaKey: false, ctrlKey: true, shiftKey: false }), true)
assert.equal(isUndoKey({ key: "z", metaKey: true, ctrlKey: false, shiftKey: true }), false)   // redo
assert.equal(isUndoKey({ key: "z", metaKey: false, ctrlKey: false, shiftKey: false }), false)
assert.equal(isTyping({ tagName: "TEXTAREA" }), true)
assert.equal(isTyping({ tagName: "INPUT" }), true)
assert.equal(isTyping({ tagName: "DIV", isContentEditable: true }), true)
assert.equal(isTyping({ tagName: "BUTTON" }), false)
assert.equal(isTyping(null), false)

// ── Instant options (2026-12-15) ────────────────────────────────────────────

{
  // As the server marks them: fonts rebuild; shape, headings and spacing switch;
  // cover switches except Split.
  const option = (key: string, instant: boolean) => ({ key, name: key, line: "", ...(instant ? { instant: true } : {}) })
  const INSTANT: DesignCatalogue = {
    ...CATALOGUE,
    parts: [
      { key: "fonts", name: "Fonts", about: "", options: [option("brand", false), option("classic", false)] },
      { key: "shape", name: "Shape", about: "", options: [option("soft", true), option("sharp", true)] },
      { key: "headings", name: "Headings", about: "", options: [option("strong", true), option("dramatic", true)] },
      { key: "spacing", name: "Spacing", about: "", options: [option("balanced", true), option("compact", true)] },
      { key: "cover", name: "Cover", about: "", options: [option("statement", true), option("split", false),
        option("year", true)] },
    ],
  }
  assert.equal(isInstantOption(INSTANT, "shape", "sharp"), true)
  assert.equal(isInstantOption(INSTANT, "fonts", "classic"), false)
  assert.equal(isInstantOption(INSTANT, "cover", "split"), false)
  assert.equal(isInstantOption(INSTANT, "width", "wide"), false)       // not in the catalogue: rebuild
  assert.equal(isInstantOption(null, "shape", "sharp"), false)

  // Only instant parts changed: switch on the page at once.
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, DEFAULTS), true)
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, { ...DEFAULTS, shape: "sharp", headings: "dramatic" }), true)
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, { ...DEFAULTS, cover: "year" }), true)
  // Anything else rebuilds: a rebuild part, an option that redraws (either way), no catalogue, no design.
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, { ...DEFAULTS, shape: "sharp", fonts: "classic" }), false)
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, { ...DEFAULTS, cover: "split" }), false)
  assert.equal(canSwitchInstantly(INSTANT, { ...DEFAULTS, cover: "split" }, DEFAULTS), false)
  assert.equal(canSwitchInstantly(null, DEFAULTS, { ...DEFAULTS, shape: "sharp" }), false)
  assert.equal(canSwitchInstantly(INSTANT, null, DEFAULTS), false)
  // A style direction that changes fonts rebuilds; one that only changes instant parts doesn't.
  assert.equal(canSwitchInstantly(INSTANT, DEFAULTS, SWISS), false)

  // What the website draws: the server's repairs while they still apply, and Dramatic + Compact.
  const year = { ...DEFAULTS, cover: "year" }
  const repair = { part: "cover" as const, chosen: "year", shown: "statement", reason: "" }
  assert.equal(shownDesign(year, [repair]).cover, "statement")
  assert.equal(shownDesign({ ...DEFAULTS, cover: "centred" }, [repair]).cover, "centred")   // moved on: repair is old
  assert.equal(shownDesign({ ...DEFAULTS, headings: "dramatic", spacing: "compact" }, []).spacing, "balanced")
  assert.equal(shownDesign({ ...DEFAULTS, headings: "strong", spacing: "compact" }, []).spacing, "compact")
  assert.deepEqual(shownDesign(DEFAULTS, []), DEFAULTS)
  assert.equal(year.cover, "year")                                       // the chosen design is untouched

  // What to switch on one website: instant parts only, and only where its own page can take them.
  const shown = shownDesign({ ...DEFAULTS, shape: "sharp", cover: "year", fonts: "classic" }, [])
  assert.deepEqual(instantSwitches(INSTANT, DEFAULTS, shown),
    { shape: "sharp", headings: "strong", spacing: "balanced", cover: "year" })
  // A page drawn with the split cover never gets a cover switch (its HTML differs).
  assert.equal(instantSwitches(INSTANT, { ...DEFAULTS, cover: "split" }, shown).cover, undefined)
  // Rebuild parts are never sent.
  assert.equal(instantSwitches(INSTANT, DEFAULTS, shown).fonts, undefined)
  assert.deepEqual(instantSwitches(INSTANT, null, shown), {})
  assert.deepEqual(instantSwitches(null, DEFAULTS, shown), {})
  assert.deepEqual(instantSwitches(INSTANT, DEFAULTS, null), {})

  // Preview on hover (2026-12-16): an instant option is tried on; nothing else changes the design.
  assert.equal(previewedDesign(INSTANT, DEFAULTS, { part: "shape", option: "sharp" })?.shape, "sharp")
  assert.equal(DEFAULTS.shape, "soft")                                                   // the design itself is untouched
  assert.equal(previewedDesign(INSTANT, DEFAULTS, { part: "fonts", option: "classic" }), DEFAULTS)   // needs a rebuild
  assert.equal(previewedDesign(INSTANT, DEFAULTS, { part: "cover", option: "split" }), DEFAULTS)
  assert.equal(previewedDesign(INSTANT, DEFAULTS, { part: "shape", option: "soft" }), DEFAULTS)      // already chosen
  assert.equal(previewedDesign(INSTANT, DEFAULTS, null), DEFAULTS)
  assert.equal(previewedDesign(INSTANT, null, { part: "shape", option: "sharp" }), null)
  assert.equal(previewedDesign(null, DEFAULTS, { part: "shape", option: "sharp" }), DEFAULTS)        // no catalogue: no preview
  // The tried-on design goes through the same rules as a real one: Dramatic + Compact shows Balanced.
  const dramatic = previewedDesign(INSTANT, { ...DEFAULTS, spacing: "compact" }, { part: "headings", option: "dramatic" })
  assert.equal(shownDesign(dramatic!, []).spacing, "balanced")
}

console.log("digitalReportStudio: all checks passed")
