/**
 * Self-check for the Digital report helpers. No framework — run it with:
 *   node lib/digitalReport.test.ts
 *
 * Pins how the server's answer is read (a blank page is refused, odd notes
 * and counts are tidied, report text is never changed), what each kind of
 * failure says, how far the phone frame shrinks, and the summary line.
 */

import assert from "node:assert/strict"
import {
  APPROVAL_NEEDED_TEXT, EMPTY_PREVIEW_TEXT, ENGINE_DOWN_TEXT, EmptyPreviewError, GENERIC_ERROR_TEXT,
  MAX_DETAIL_CHARS, MIN_PHONE_SCALE, PHONE_BEZEL, PHONE_SIZE, STAGE_PADDING, TOO_LONG_TEXT,
  buildButtonLabel, countsSummary, phoneFrameScale, previewErrorText, previewFromResponse,
  actionErrorText, layoutStatusText, publicLink, publishStatusText, readFrameMessage,
  variantDescription, variantName,
} from "./digitalReport.ts"
import type { PublishState } from "./api/digitalReport.ts"

const COUNTS = { pages: 9, scenes: 40, figures: 42, tables: 6, sections: 11, text_only_sections: 2 }

// ── previewFromResponse ─────────────────────────────────────────────────────

// A normal answer comes through untouched.
{
  const preview = previewFromResponse({ html: "<!DOCTYPE html><p>Hi</p>", notes: ["One note."], counts: COUNTS })
  assert.deepEqual(preview, {
    html: "<!DOCTYPE html><p>Hi</p>", notes: ["One note."], counts: COUNTS, scenes: {}, layout: null,
  })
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

// ── phoneFrameScale ─────────────────────────────────────────────────────────

const FRAME_W = PHONE_SIZE.width + 2 * PHONE_BEZEL
const FRAME_H = PHONE_SIZE.height + 2 * PHONE_BEZEL

// Plenty of room: full size, never bigger.
assert.equal(phoneFrameScale(3000, 3000), 1)
assert.equal(phoneFrameScale(FRAME_W + 2 * STAGE_PADDING, FRAME_H + 2 * STAGE_PADDING), 1)

// Short area (a laptop): shrinks to fit the height.
{
  const scale = phoneFrameScale(1200, 600)
  assert.ok(scale < 1)
  assert.ok(FRAME_H * scale <= 600 - 2 * STAGE_PADDING, "the phone fits the height")
}

// Narrow area (the app on a phone): shrinks to fit the width.
{
  const scale = phoneFrameScale(340, 2000)
  assert.ok(FRAME_W * scale <= 340 - 2 * STAGE_PADDING, "the phone fits the width")
}

// Not measured yet, hidden, or nonsense: full size rather than zero.
for (const [w, h] of [[0, 0], [0, 800], [800, 0], [-5, 800], [Number.NaN, 800]]) {
  assert.equal(phoneFrameScale(w, h), 1)
}

// Tiny area: stops at the readable minimum.
assert.equal(phoneFrameScale(60, 60), MIN_PHONE_SCALE)

// Rounded down to 2 decimals, so it never pokes out by a fraction of a pixel.
{
  const scale = phoneFrameScale(1200, 700)
  assert.equal(scale, Math.floor(scale * 100) / 100)
}

// ── countsSummary ───────────────────────────────────────────────────────────

assert.equal(countsSummary(COUNTS), "9 pages · 42 figures · 6 tables")
assert.equal(countsSummary({ ...COUNTS, pages: 1, figures: 1, tables: 1 }), "1 page · 1 figure · 1 table")
assert.equal(countsSummary({ ...COUNTS, figures: 0, tables: 0 }), "9 pages")
assert.equal(countsSummary({ ...COUNTS, pages: 0, figures: 0, tables: 0 }), "0 pages")

// ── buildButtonLabel ────────────────────────────────────────────────────────

assert.equal(buildButtonLabel(false, false), "Build preview")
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
    layout: { made_by: "ai", made_at: "2026-12-13T10:42:00Z" },
    arranged_by_ai: true,
  })
  assert.deepEqual(Object.keys(preview?.scenes ?? {}), ["b3Bz.1"])
  assert.equal(preview?.scenes["b3Bz.1"].can_move_down, false)
  assert.equal(preview?.layout?.made_by, "ai")
  assert.equal(preview?.arranged_by_ai, true)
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
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "scene", id: "b3Bz.1" }), { type: "scene", id: "b3Bz.1" })
assert.deepEqual(readFrameMessage({ source: "digital-report", type: "focus", id: "b3Bz.0" }), { type: "focus", id: "b3Bz.0" })
for (const junk of [
  null, "scene", 42, {}, { type: "scene", id: "x" }, { source: "evil", type: "scene", id: "x" },
  { source: "digital-report", type: "navigate", id: "x" }, { source: "digital-report", type: "scene", id: "" },
  { source: "digital-report", type: "scene", id: 7 }, { source: "digital-report", type: "scene", id: "x".repeat(201) },
]) {
  assert.equal(readFrameMessage(junk), null, `expected null for ${JSON.stringify(junk)}`)
}

// ── Slice 3: publishing ─────────────────────────────────────────────────────

const LIVE: PublishState = {
  slug: "nahr-2025-k7f3q9", url: null, live_version: 2, public: false, unpublished_at: null,
  versions: [{ n: 2, published_at: "2026-12-13T10:00:00Z" }, { n: 1, published_at: "2026-12-12T09:00:00Z" }],
}

// The link: the server's own, else Centriyon's address + /r/<slug>/, else none.
assert.equal(publicLink({ ...LIVE, url: "https://app.centriyon.com/r/nahr-2025-k7f3q9/" }, "http://x"),
  "https://app.centriyon.com/r/nahr-2025-k7f3q9/")
assert.equal(publicLink(LIVE, "http://localhost:8080/"), "http://localhost:8080/r/nahr-2025-k7f3q9/")
assert.equal(publicLink(LIVE, ""), null)
assert.equal(publicLink(null, "http://localhost:8080"), null)

// The status line.
assert.equal(publishStatusText(null), "Not published yet")
assert.ok(publishStatusText(LIVE).startsWith("Live: version 2, published "))
assert.ok(publishStatusText({ ...LIVE, unpublished_at: "2026-12-13T11:00:00Z" }).startsWith("Offline since "))

// Failed actions say what happened, never a crash's text.
assert.equal(actionErrorText({ status: 409, details: { detail: "The digital report hasn't been published yet." } }, "x"),
  "The digital report hasn't been published yet.")
assert.equal(actionErrorText({ status: 409 }, "x"), APPROVAL_NEEDED_TEXT)
assert.equal(actionErrorText({ status: 422, details: { detail: "Paragraphs stay in the report's order." } }, "x"),
  "Paragraphs stay in the report's order.")
assert.equal(actionErrorText({ status: 500, details: { detail: "Traceback (most recent call last)" } }, "Couldn't publish."),
  "Couldn't publish.")
assert.equal(actionErrorText({ code: "ECONNABORTED" }, "x"), TOO_LONG_TEXT)

console.log("digitalReport: all checks passed")
