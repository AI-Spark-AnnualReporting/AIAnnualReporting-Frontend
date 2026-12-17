/**
 * Self-check for the Digital report helpers. No framework — run it with:
 *   node lib/digitalReport.test.ts
 *
 * Pins how the server's answer is read (a blank page is refused, odd notes
 * and counts are tidied, report text is never changed), what each kind of
 * failure says, the summary line, and Save vs Download (never both on).
 */

import assert from "node:assert/strict"
import {
  APPROVAL_NEEDED_TEXT, EMPTY_PREVIEW_TEXT, ENGINE_DOWN_TEXT, EmptyPreviewError, GENERIC_ERROR_TEXT, MAX_DETAIL_CHARS, TOO_LONG_TEXT, buildButtonLabel, cleanLayout, cleanSaved, countsSummary, downloadBlockedReason, downloadFileName, previewErrorText, previewFromResponse, actionErrorText, layoutStatusText, readFrameMessage, sameLayout, saveStateOf, cleanBrief, cleanCatalogue, cleanDesign, saveStatusText, savedWhenText, variantDescription, variantName, cleanTemplate, partsOfTemplate,
} from "./digitalReport.ts"
import type { DigitalReportLayout } from "./api/digitalReport.ts"

const COUNTS = { pages: 9, scenes: 40, figures: 42, tables: 6, sections: 11, text_only_sections: 2 }

// ── previewFromResponse ─────────────────────────────────────────────────────

// A normal answer comes through untouched.
{
  const preview = previewFromResponse({ html: "<!DOCTYPE html><p>Hi</p>", notes: ["One note."], counts: COUNTS })
  assert.deepEqual(preview, {
    html: "<!DOCTYPE html><p>Hi</p>", notes: ["One note."], counts: COUNTS, scenes: {}, layout: null,
    fingerprint: "", saved: null, design: null, repairs: [], ai_design: null,
  })
  // The AI designer's layer comes back checked (2026-12-16).
  assert.deepEqual(previewFromResponse({ html: "<p>x</p>", ai_design: { look: ":root{}", parts: { cover: { css: "a{}", js: 3 } } } })?.ai_design,
    { look: ":root{}", parts: { cover: { css: "a{}" } }, summary: "", brief: "", pending: [] })
}

// No page to show: null, whatever else came with it.
for (const raw of [null, undefined, "html", 42, [], {}, { html: "" }, { html: "   \n " }, { html: 12 }, { notes: ["x"] }]) {
  assert.equal(previewFromResponse(raw), null, `expected null for ${JSON.stringify(raw)}`)
}

// The HTML is passed on exactly, including script, Arabic and odd characters.
{
  const html = "<html dir=\"rtl\"><script>alert(1)</script><p>التقرير السنوي 2025 — ٪12.4 & \"quotes\"</p></html>"
  assert.equal(previewFromResponse({ html, notes: [], counts: COUNTS })?.html, html)
}

// Notes: only non-blank strings, trimmed; a non-list gives none.
{
  const preview = previewFromResponse({
    html: "<p>x</p>",
    notes: ["  Keep me.  ", "", "   ", 7, null, { text: "no" }, "<b>shown as text</b>", "ملاحظة"],
    counts: COUNTS,
  })
  assert.deepEqual(preview?.notes, ["Keep me.", "<b>shown as text</b>", "ملاحظة"])
  assert.deepEqual(previewFromResponse({ html: "<p>x</p>", notes: "one note" })?.notes, [])
  assert.deepEqual(previewFromResponse({ html: "<p>x</p>" })?.notes, [])
}

// Counts: missing, negative, fractional or non-numbers become safe whole numbers.
{
  const preview = previewFromResponse({
    html: "<p>x</p>",
    counts: { pages: 3.7, scenes: -2, figures: "12", tables: Number.NaN, sections: Infinity },
  })
  assert.deepEqual(preview?.counts, {
    pages: 3, scenes: 0, figures: 0, tables: 0, sections: 0, text_only_sections: 0,
  })
  assert.deepEqual(previewFromResponse({ html: "<p>x</p>", counts: null })?.counts.pages, 0)
}

// ── previewErrorText ────────────────────────────────────────────────────────

// 409: not approved yet, whatever the server worded.
assert.equal(
  previewErrorText({ status: 409, details: { detail: "Create Design opens once the report is approved." } }),
  APPROVAL_NEEDED_TEXT,
)
assert.equal(previewErrorText({ status: 409 }), APPROVAL_NEEDED_TEXT)

// 502: the server's own sentence, else the engine sentence.
assert.equal(
  previewErrorText({ status: 502, details: { detail: "The page engine didn't respond. Try again in a minute." } }),
  "The page engine didn't respond. Try again in a minute.",
)
assert.equal(previewErrorText({ status: 502, details: { detail: "Custom engine words." } }), "Custom engine words.")
assert.equal(previewErrorText({ status: 502 }), ENGINE_DOWN_TEXT)
// A gateway's HTML error page arrives as a string body: never shown.
assert.equal(previewErrorText({ status: 502, details: "<html><body>Bad Gateway</body></html>" }), ENGINE_DOWN_TEXT)
assert.equal(previewErrorText({ status: 502, details: { detail: "   " } }), ENGINE_DOWN_TEXT)
assert.equal(previewErrorText({ status: 502, details: { detail: ["not", "a", "string"] } }), ENGINE_DOWN_TEXT)
// A raw axios error (no interceptor) is read too.
assert.equal(previewErrorText({ status: 502, response: { data: { detail: "From axios." } } }), "From axios.")

// Timeout, dropped connection and a gateway timeout.
assert.equal(previewErrorText({ code: "ECONNABORTED", error: "TIMEOUT" }), TOO_LONG_TEXT)
assert.equal(previewErrorText({ code: "ETIMEDOUT" }), TOO_LONG_TEXT)
assert.equal(previewErrorText({ code: "ERR_NETWORK", error: "NETWORK" }), TOO_LONG_TEXT)
assert.equal(previewErrorText({ error: "TIMEOUT" }), TOO_LONG_TEXT)
assert.equal(previewErrorText({ status: 504 }), TOO_LONG_TEXT)

// A server crash never shows its detail.
assert.equal(previewErrorText({ status: 500, details: { detail: "Traceback: KeyError 'x'" } }), GENERIC_ERROR_TEXT)
assert.equal(previewErrorText({ status: 503 }), GENERIC_ERROR_TEXT)

// 403 / 404 / 422: the server's plain sentence.
assert.equal(
  previewErrorText({ status: 403, details: { detail: "Your account is not currently acting on any company." } }),
  "Your account is not currently acting on any company.",
)
assert.equal(previewErrorText({ status: 404, details: { detail: "Cycle not found." } }), "Cycle not found.")
assert.equal(previewErrorText({ status: 404 }), GENERIC_ERROR_TEXT)

// A very long sentence is cut, and ends in "…".
{
  const text = previewErrorText({ status: 422, details: { detail: "x".repeat(5000) } })
  assert.equal(text.length, MAX_DETAIL_CHARS)
  assert.ok(text.endsWith("…"))
}
// Exactly at the limit: left alone.
assert.equal(previewErrorText({ status: 422, details: { detail: "y".repeat(MAX_DETAIL_CHARS) } }).length, MAX_DETAIL_CHARS)

// Script in a detail is returned as text (React prints it, never runs it).
assert.equal(
  previewErrorText({ status: 422, details: { detail: "<script>alert(1)</script>" } }),
  "<script>alert(1)</script>",
)

// An empty answer, and anything that isn't an error object at all.
assert.equal(previewErrorText(new EmptyPreviewError()), EMPTY_PREVIEW_TEXT)
for (const odd of [null, undefined, "boom", 42, new Error("TypeError: x is undefined"), {}]) {
  assert.equal(previewErrorText(odd), GENERIC_ERROR_TEXT, `expected the general text for ${String(odd)}`)
}

// ── countsSummary ───────────────────────────────────────────────────────────

assert.equal(countsSummary(COUNTS), "9 pages · 42 figures · 6 tables")
assert.equal(countsSummary({ ...COUNTS, pages: 1, figures: 1, tables: 1 }), "1 page · 1 figure · 1 table")
assert.equal(countsSummary({ ...COUNTS, figures: 0, tables: 0 }), "9 pages")
assert.equal(countsSummary({ ...COUNTS, pages: 0, figures: 0, tables: 0 }), "0 pages")

// ── buildButtonLabel ────────────────────────────────────────────────────────

assert.equal(buildButtonLabel(false, false), "Build digital report")
assert.equal(buildButtonLabel(true, false), "Rebuild")
assert.equal(buildButtonLabel(false, true), "Building…")
assert.equal(buildButtonLabel(true, true), "Building…")



// ── Slice 2: blocks, looks and the frame's messages ─────────────────────────

// Block descriptions: kept when well-formed, dropped when not.
{
  const preview = previewFromResponse({
    html: "<p>x</p>", notes: [], counts: COUNTS,
    scenes: {
      "b3Bz.1": { type: "figures", variant: "band", variants: ["cards", "spotlight", "stack", "band"],
        label: "6 figures: Revenue…", section: "Highlights", page: "2025 at a glance",
        can_move_up: true, can_move_down: false, fixed_order: false },
      "bad.1": { type: "hologram", variant: "x", variants: ["x"] },
      "bad.2": { type: "figures", variant: "nope", variants: ["cards"] },
      "bad.3": "junk",
    },
    layout: { made_by: "ai", made_at: "2026-12-13T10:42:00Z", sections: {}, home_figures: [] },
    fingerprint: "abc",
    saved: { fingerprint: "abc", saved_at: "2026-12-14T09:00:00Z", saved_by: "Sara" },
    arranged_by_ai: true,
  })
  assert.deepEqual(Object.keys(preview?.scenes ?? {}), ["b3Bz.1"])
  assert.equal(preview?.scenes["b3Bz.1"].can_move_down, false)
  assert.equal(preview?.layout?.made_by, "ai")
  assert.equal(preview?.arranged_by_ai, true)
  assert.equal(preview?.fingerprint, "abc")
  assert.equal(preview?.saved?.saved_by, "Sara")
}

// A layout that isn't an object, and scenes that aren't an object, are ignored.
{
  const preview = previewFromResponse({ html: "<p>x</p>", notes: [], counts: COUNTS, scenes: ["x"], layout: "ai" })
  assert.deepEqual(preview?.scenes, {})
  assert.equal(preview?.layout, null)
}

// Looks have plain names and descriptions; an unknown one falls back to its key.
assert.equal(variantName("figures", "spotlight"), "Spotlight")
assert.ok(variantDescription("statement", "poster").length > 10)
assert.equal(variantName("figures", "hologram"), "hologram")
// Slice 4: the two new table looks have names and descriptions.
assert.equal(variantName("table", "chart"), "Chart")
assert.equal(variantName("table", "timeline"), "Timeline")
assert.ok(variantDescription("table", "chart").includes("full table"))
assert.ok(variantDescription("table", "timeline").length > 10)
assert.equal(variantDescription("figures", "hologram"), "")

// Who arranged the website.
assert.equal(layoutStatusText(null), "Standard layout")
assert.ok(layoutStatusText({ made_by: "ai", made_at: "2026-12-13T10:42:00Z" }).startsWith("Arranged by AI · "))
assert.equal(layoutStatusText({ made_by: "pm", made_at: null }), "Your arrangement")
assert.equal(layoutStatusText({ made_by: "ai", made_at: "not a date" }), "Arranged by AI")

// Only our own message shape is read from the frame.
// The studio's messages (2026-12-14).
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "ready" }), { type: "ready" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "pick-cancel" }), { type: "pick-cancel" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "pick", target: "scene:b3Bz.1", label: "Figures" }),
  { type: "pick", target: "scene:b3Bz.1", label: "Figures" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "pick", target: "part:opener:page-2", label: 7 }),
  { type: "pick", target: "part:opener:page-2", label: "" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "focus", id: "b3Bz.0" }), { type: "focus", id: "b3Bz.0" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "scroll", page: "page-2", ratio: 1.7 }),
  { type: "scroll", page: "page-2", ratio: 1, anchor: null })
// The piece on the reading line (2026-12-16): kept when it is a real pick name with numbers, tidied into range.
const anchorOf = (data: unknown) => {
  const message = readFrameMessage(data)
  return message?.type === "scroll" ? message.anchor : undefined
}
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "scroll", page: "page-2", ratio: 0.4,
  anchor: { value: "scene:b3Bz.1", share: 0.25, gap: 0 } }),
  { type: "scroll", page: "page-2", ratio: 0.4, anchor: { value: "scene:b3Bz.1", share: 0.25, gap: 0 } })
assert.deepEqual(anchorOf({ source: "digital-report", type: "scroll", page: "p", ratio: 0.4,
  anchor: { value: "part:contents", share: 3, gap: -99999 } }), { value: "part:contents", share: 1, gap: -4000 })
for (const anchor of [{ value: "javascript:alert(1)", share: 0, gap: 0 }, { value: "scene:x", share: "half", gap: 0 },
  { value: "scene:x", share: 0, gap: Number.NaN }, "scene:x", 7]) {
  // A bad anchor is dropped; the scroll message itself still counts (the share of the page is used).
  assert.equal(anchorOf({ source: "digital-report", type: "scroll", page: "p", ratio: 0.4, anchor }), null)
}
for (const junk of [
  null, "scene", 42, {}, { type: "ready" }, { source: "evil", type: "ready" },
  { source: "digital-report", type: "navigate", id: "x" }, { source: "digital-report", type: "focus", id: "" },
  { source: "digital-report", type: "focus", id: 7 }, { source: "digital-report", type: "focus", id: "x".repeat(201) },
  { source: "digital-report", type: "pick", target: "javascript:alert(1)" },
  { source: "digital-report", type: "pick", target: "scene:<img src=x>" },
  { source: "digital-report", type: "scroll", page: "p", ratio: "half" },
  // The old edit-mode message is no longer read.
  { source: "digital-report", type: "scene", id: "b3Bz.1" },
]) {
  assert.equal(readFrameMessage(junk), null, `expected null for ${JSON.stringify(junk)}`)
}

// ── The draft layout and the saved copy ─────────────────────────────────────

// A layout is kept whole (the browser sends it back); without a sections map it isn't one.
{
  const layout = cleanLayout({ made_by: "pm", made_at: null, sections: { ops: { scenes: [] } }, home_figures: ["a/f0", 3], v: 1 })
  assert.deepEqual(layout?.sections, { ops: { scenes: [] } })
  assert.deepEqual(layout?.home_figures, ["a/f0"])
  assert.equal(layout?.v, 1)
  for (const junk of [null, "x", [], {}, { sections: [] }, { sections: "x" }]) {
    assert.equal(cleanLayout(junk), null, `expected null for ${JSON.stringify(junk)}`)
  }
  assert.equal(cleanLayout({ sections: {} })?.made_by, "pm")
}

// The saved copy needs a fingerprint.
assert.equal(cleanSaved({ fingerprint: "" }), null)
assert.equal(cleanSaved({ saved_at: "x" }), null)
assert.deepEqual(cleanSaved({ fingerprint: "f", saved_at: 7 }), { fingerprint: "f", saved_at: null, saved_by: null })

// Two layouts are the same when their blocks are, whatever the key order or who made them.
{
  const first: DigitalReportLayout = { made_by: "ai", made_at: "1", sections: { a: { x: 1, y: [1, 2] }, b: {} }, home_figures: ["f"] }
  const second: DigitalReportLayout = { made_by: "pm", made_at: "2", sections: { b: {}, a: { y: [1, 2], x: 1 } }, home_figures: ["f"] }
  assert.equal(sameLayout(first, second), true)
  assert.equal(sameLayout(first, { ...second, home_figures: [] }), false)
  assert.equal(sameLayout(first, null), false)
  assert.equal(sameLayout(null, null), true)
}

// ── Save vs Download ────────────────────────────────────────────────────────

const SAVED = { fingerprint: "abc", saved_at: "2026-12-14T09:38:00Z", saved_by: "Sara" }

// Nothing saved yet.
assert.equal(saveStateOf({ saved: null, previewFingerprint: "abc", pagesChanged: false, layoutChanged: false }), "none")
// What is on screen is what was saved.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "abc", pagesChanged: false, layoutChanged: false }), "saved")
// Still loading the saved website: saved.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: null, pagesChanged: false, layoutChanged: false }), "saved")
// The PM changed a block, or the pages.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "xyz", pagesChanged: false, layoutChanged: true }), "unsaved")
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "abc", pagesChanged: true, layoutChanged: false }), "unsaved")
// The same website by another route (e.g. back to the standard arrangement after editing): saved.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "abc", pagesChanged: false, layoutChanged: true }), "saved")
// Nothing changed by the PM, but the report did.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "xyz", pagesChanged: false, layoutChanged: false }), "changed")

// Download only when everything is saved; never both buttons on.
assert.equal(downloadBlockedReason("saved", true), null)
assert.ok(downloadBlockedReason("unsaved", true)?.includes("Save"))
assert.ok(downloadBlockedReason("changed", true)?.includes("Save"))
assert.ok(downloadBlockedReason("none", false)?.includes("Build"))
assert.ok(downloadBlockedReason("saved", false)?.includes("Build"))

// The status pill's words.
{
  const today = new Date("2026-12-14T12:00:00Z")
  assert.ok(saveStatusText("saved", SAVED, today).startsWith("Saved · "))
  assert.equal(saveStatusText("saved", null, today), "Saved")
  assert.equal(saveStatusText("unsaved", SAVED, today), "Unsaved changes")
  assert.equal(saveStatusText("changed", SAVED, today), "The report changed since you saved")
  assert.equal(saveStatusText("none", null, today), "Not saved yet")
  assert.equal(savedWhenText("not a date", today), "")
  assert.equal(savedWhenText(null, today), "")
  // Another day shows the date too.
  assert.ok(savedWhenText("2026-12-01T09:00:00Z", today).includes(","))
}

// The downloaded file's name: the server's, when it is a plain .html name.
assert.equal(downloadFileName('attachment; filename="nahr-water-2025-digital-report.html"'), "nahr-water-2025-digital-report.html")
assert.equal(downloadFileName('attachment; filename="../../evil.sh"'), "digital-report.html")
assert.equal(downloadFileName(""), "digital-report.html")
assert.equal(downloadFileName('attachment; filename=".html"'), "digital-report.html")

// Failed actions say what happened, never a crash's text.
assert.equal(actionErrorText({ status: 409, details: { detail: "The report changed since you saved. Save again, then download." } }, "x"),
  "The report changed since you saved. Save again, then download.")
assert.equal(actionErrorText({ status: 409 }, "x"), APPROVAL_NEEDED_TEXT)
assert.equal(actionErrorText({ status: 422, details: { detail: "Paragraphs stay in the report's order." } }, "x"),
  "Paragraphs stay in the report's order.")
assert.equal(actionErrorText({ status: 500, details: { detail: "Traceback (most recent call last)" } }, "Couldn't save."),
  "Couldn't save.")
assert.equal(actionErrorText({ code: "ECONNABORTED" }, "x"), TOO_LONG_TEXT)

// ── The design (design studio) ─────────────────────────────────────────────

{
  const design = { fonts: "classic", headings: "strong", titles: "caps", colour: "dark", shape: "soft", spacing: "balanced",
    accent: "none", buttons: "pill", home: "story", contents: "list", layout: "bands", cover: "split", opener: "number",
    header: "clear", navigation: "floating", next: "big", dividers: "none", motion: "lively", figures: "cards",
    tables: "lined", reading: "large", palette: "muted", surface: "grain", depth: "flat", width: "narrow",
    kickers: "pill", sections: "banner", footer: "signature", charts: "mono" }
  const preview = previewFromResponse({ html: "<p>x</p>", design, repairs: [
    { part: "cover", chosen: "split", shown: "statement", reason: "No headline figures yet." },
    { part: "sparkle", chosen: "x", shown: "y", reason: "junk" },
  ], assistant: { reply: "Done.", changes: [{ kind: "design", part: "colour", option: "dark" },
    { kind: "block", block: "a.1", action: "look", look: "band" }, { kind: "design", part: "nope", option: "x" }],
    suggestions: ["fonts", "nope", "motion"], cannot: "" } })
  assert.deepEqual(preview?.design, design)
  assert.deepEqual(preview?.repairs, [{ part: "cover", chosen: "split", shown: "statement", reason: "No headline figures yet." }])
  assert.deepEqual(preview?.assistant?.changes, [{ kind: "design", part: "colour", option: "dark" },
    { kind: "block", block: "a.1", action: "look", look: "band" }])
  assert.deepEqual(preview?.assistant?.suggestions, ["fonts", "motion"])
  // A design missing a part, or with odd values, is not trusted at all.
  assert.equal(cleanDesign({ ...design, tables: undefined }), null)
  assert.equal(cleanDesign({ ...design, charts: undefined }), null)
  assert.equal(cleanDesign({ ...design, colour: "<b>dark</b>" }), null)
  assert.equal(cleanDesign("dark"), null)
  assert.deepEqual(cleanBrief({ feel: "calm", readers: 3, colour: "dark", x: "y" }), { feel: "calm", colour: "dark" })
  const catalogue = cleanCatalogue({ defaults: design, parts: [
    { key: "fonts", name: "Fonts", about: "Typefaces.", options: [{ key: "brand", name: "Brand", line: "Yours" }] },
    { key: "nope", name: "Nope", options: [{ key: "a", name: "A" }] },
    { key: "shape", name: "Shape", options: [{ key: "soft", name: "" }] },
  ], directions: [{ key: "swiss", name: "Swiss precise", line: "Grid", design },
    { key: "broken", name: "Broken", design: { fonts: "classic" } }, { key: "x", design }],
  brief_questions: [{ key: "feel", question: "How?", answers: [{ key: "calm", name: "Calm", line: "" }] }] })
  assert.deepEqual(catalogue?.parts.map((part) => part.key), ["fonts"])
  // A direction is kept only with a name and a full design.
  assert.deepEqual(catalogue?.directions.map((direction) => direction.key), ["swiss"])
  assert.equal(catalogue?.brief_questions.length, 1)
  assert.equal(cleanCatalogue({ parts: [], brief_questions: [] }), null)

  // Instant options (2026-12-15): only a real true counts; anything else rebuilds.
  const flagged = cleanCatalogue({ defaults: design, brief_questions: [], parts: [
    { key: "shape", name: "Shape", options: [{ key: "soft", name: "Soft", instant: true },
      { key: "sharp", name: "Sharp", instant: "true" }, { key: "round", name: "Round" }] }] })
  assert.deepEqual(flagged?.parts[0].options.map((option) => option.instant), [true, undefined, undefined])
  // An old server sends no flags: nothing is instant, every change rebuilds as before.
  assert.equal(catalogue?.parts[0].options[0].instant, undefined)
}

// ── Speed (2026-12-15): answers without a page, and the status while a build is on its way ──

{
  const quiet = { html: null, notes: [], counts: COUNTS, fingerprint: "f1", scenes: {}, layout: null, saved: null }
  // A build that asked for no page reads the answer; its html is "".
  assert.equal(previewFromResponse(quiet, true)?.html, "")
  assert.equal(previewFromResponse(quiet, true)?.fingerprint, "f1")
  // The same answer to a build that wanted the page is refused (a blank frame otherwise).
  assert.equal(previewFromResponse(quiet), null)
  // Without a page, the answer still has to be a preview answer.
  assert.equal(previewFromResponse({ html: null, notes: [] }, true), null)
  assert.equal(previewFromResponse("junk", true), null)
  // A page that came anyway is kept.
  assert.equal(previewFromResponse({ ...quiet, html: "<p>x</p>" }, true)?.html, "<p>x</p>")
}

// A changed draft is unsaved at once, before its build answers…
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "abc", pagesChanged: false, layoutChanged: true,
  draftPending: true }), "unsaved")
// …and back to the saved draft is saved, not a false "the report changed".
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "xyz", pagesChanged: false, layoutChanged: false,
  draftPending: true }), "saved")
// Changed pages and the first build win as before.
assert.equal(saveStateOf({ saved: SAVED, previewFingerprint: "abc", pagesChanged: true, layoutChanged: false,
  draftPending: true }), "unsaved")
assert.equal(saveStateOf({ saved: null, previewFingerprint: null, pagesChanged: false, layoutChanged: true,
  draftPending: true }), "none")

{
  // Website templates (2026-12-17): read from the catalogue, only known keys and parts.
  assert.equal(cleanTemplate("minimal"), "minimal")
  assert.equal(cleanTemplate("fancy"), null)
  assert.equal(cleanTemplate(undefined), null)
  const option = { key: "a", name: "A", line: "" }
  const raw = {
    defaults: { fonts: "classic", headings: "strong", titles: "caps", colour: "dark", shape: "soft", spacing: "balanced",
      accent: "none", buttons: "pill", home: "story", contents: "list", layout: "bands", cover: "split", opener: "number",
      header: "clear", navigation: "floating", next: "big", dividers: "none", motion: "lively", figures: "cards",
      tables: "lined", reading: "large", palette: "muted", surface: "grain", depth: "flat", width: "narrow",
      kickers: "pill", sections: "banner", footer: "signature", charts: "mono" },
    brief_questions: [{ key: "feel", question: "How?", answers: [option] }],
    directions: [],
    parts: [{ key: "fonts", name: "Fonts", about: "", options: [option] }, { key: "cover", name: "Cover", about: "", options: [option] }],
    templates: [
      { key: "showcase", name: "Showcase", line: "Bold", parts: ["fonts", "cover"] },
      { key: "minimal", name: "Minimal", line: "Calm", parts: ["fonts", "not-a-part"] },
      { key: "weird", name: "Weird", line: "", parts: [] },
    ],
  }
  const catalogue = cleanCatalogue(raw)
  assert.ok(catalogue)
  if (catalogue) {
    assert.deepEqual(catalogue.templates.map((item) => item.key), ["showcase", "minimal"])
    assert.deepEqual(catalogue.templates[1].parts, ["fonts"])
    assert.deepEqual(partsOfTemplate(catalogue, "minimal"), ["fonts"])
    assert.deepEqual(partsOfTemplate(catalogue, "showcase"), ["fonts", "cover"])
    // An unknown template, or a catalogue from before templates: every part.
    assert.deepEqual(partsOfTemplate(catalogue, null), ["fonts", "cover"])
    assert.deepEqual(partsOfTemplate(cleanCatalogue({ ...raw, templates: undefined }), "minimal"), ["fonts", "cover"])
  }
  assert.equal(variantName("figures", "infographic"), "Infographic")
  assert.match(variantDescription("figures", "infographic"), /rings, bars and arrows/i)
}

console.log("digitalReport: all checks passed")
