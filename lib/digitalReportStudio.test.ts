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
  MAX_MESSAGE_CHARS, MAX_UNDO, answerName, changeText, counterText, designDifferences, designSummary,
  isTyping, isUndoKey, messageProblem, nextQuestion, optionName, partsForTarget, placeholderFor, pushUndo,
  questionProgress, siteWideNote, targetFrom, targetTitle, tidyMessage,
} from "./digitalReportStudio.ts"

const DEFAULTS: SiteDesign = {
  fonts: "brand", headings: "strong", colour: "rich", shape: "soft", spacing: "balanced", accent: "none",
  cover: "statement", opener: "number", navigation: "floating", motion: "lively", figures: "cards", tables: "lined",
}

const CATALOGUE: DesignCatalogue = {
  defaults: DEFAULTS,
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
assert.deepEqual(partsForTarget(targetFrom("part:navigation"), SCENES), ["navigation"])
assert.deepEqual(partsForTarget(targetFrom("scene:aGk.0"), SCENES), ["figures"])
assert.deepEqual(partsForTarget(targetFrom("scene:aGk.1"), SCENES), ["tables"])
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
assert.match(messageProblem("x".repeat(MAX_MESSAGE_CHARS + 1)) ?? "", /200 characters/)
// Extra spaces don't count against the limit (the server tidies them too).
assert.equal(messageProblem(`${"x".repeat(100)}          ${"y".repeat(99)}`), null)
assert.equal(messageProblem("ألوان أهدأ"), null)
assert.equal(counterText("short"), null)
assert.equal(counterText("x".repeat(149)), null)
assert.equal(counterText("x".repeat(150)), "150 / 200")
assert.equal(counterText("x".repeat(230)), "230 / 200")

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

assert.deepEqual(designSummary(CATALOGUE, DEFAULTS), [])
assert.deepEqual(designSummary(CATALOGUE, { ...DEFAULTS, fonts: "classic", shape: "sharp" }), ["Fonts: Classic", "Shape: Sharp"])
assert.deepEqual(designSummary(null, DEFAULTS), [])

assert.deepEqual(designDifferences(DEFAULTS, { ...DEFAULTS, shape: "sharp" }), [{ part: "shape", option: "sharp" }])
assert.deepEqual(designDifferences(DEFAULTS, DEFAULTS), [])
assert.equal(designDifferences(null, DEFAULTS).length, 12)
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

console.log("digitalReportStudio: all checks passed")
