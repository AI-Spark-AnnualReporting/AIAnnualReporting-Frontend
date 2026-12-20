/**
 * Self-check for the full-screen preview's layout maths. No framework — run it with:
 *   node lib/previewLayout.test.ts
 *
 * The thing worth pinning is the two-page pairing: pages pair 1 | 2, 3 | 4,
 * with no lonely first page (the old view pushed page 1 to the right).
 */

import assert from "node:assert/strict"

import {
  TWO_PAGE_GAP,
  isLeftPage,
  pageWidthFor,
  pinchZoomFactor,
  readingPoint,
  rowWidthFor,
  scrollTopForReadingPoint,
} from "./previewLayout.ts"

// ── Two pages pair 1 | 2, 3 | 4 ────────────────────────────────────────────
assert.equal(isLeftPage(0), true, "page 1 is on the left, not alone on the right")
assert.equal(isLeftPage(1), false, "page 2 sits next to page 1")
assert.equal(isLeftPage(2), true, "page 3 starts the next row")
assert.equal(isLeftPage(3), false)
// An odd run ends with its last page alone on the left, like macOS Preview.
assert.equal(isLeftPage(4), true)

// ── Page width at 100% ────────────────────────────────────────────────────
// One page fills the room, up to the cap.
assert.equal(pageWidthFor(800, false, 1100), 800)
assert.equal(pageWidthFor(1600, false, 1100), 1100, "never wider than the cap")
assert.equal(pageWidthFor(100, false, 1100), 240, "a tiny window still shows a page")
// Two pages share the room and the gap between them.
assert.equal(pageWidthFor(816, true, 1100), (816 - TWO_PAGE_GAP) / 2)
assert.equal(pageWidthFor(3000, true, 1100), 1100, "each page keeps the same cap")
assert.equal(pageWidthFor(100, true, 1100), 120, "a tiny window still shows two pages")
// Two pages at 100% fill the room exactly: pages + gap = room.
assert.equal(rowWidthFor(pageWidthFor(816, true, 1100), true), 816)
assert.equal(rowWidthFor(500, false), 500)
// Zero room (before the first measure) does not go negative.
assert.ok(pageWidthFor(0, true, 1100) > 0)
assert.ok(pageWidthFor(0, false, 1100) > 0)

// ── Keep my place when the width changes ──────────────────────────────────
// Middle of the view at 1500 of 3000 → halfway.
assert.equal(readingPoint(1000, 3000, 1000), 0.5)
// Pages got taller (chat closed): the same halfway point comes back to the middle.
assert.equal(scrollTopForReadingPoint(0.5, 4000, 1000), 1500)
// Nothing measured yet → the top, never NaN.
assert.equal(readingPoint(0, 0, 0), 0)
// At the very top, the view stays at the very top whatever the new height
// (keeping the middle still would push the cover up under the toolbar).
assert.equal(readingPoint(0, 3000, 1000), 0)
assert.equal(scrollTopForReadingPoint(readingPoint(0, 3000, 1000), 4000, 1000), 0)
// Never a negative scroll.
assert.equal(scrollTopForReadingPoint(0.01, 1000, 1000), 0)
// A round trip lands where it started.
const point = readingPoint(2345, 9000, 820)
assert.equal(Math.round(scrollTopForReadingPoint(point, 9000, 820)), 2345)

// ── Pinch to zoom follows the fingers ─────────────────────────────────────
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
// No movement, no zoom.
assert.equal(pinchZoomFactor(0, 0), 1)
// Negative deltaY zooms in, positive zooms out.
assert.ok(pinchZoomFactor(-4, 0) > 1)
assert.ok(pinchZoomFactor(4, 0) < 1)
// A small pinch (20 events of 2px) is a small zoom: about 49%, not 400%.
let pinch = 1
for (let i = 0; i < 20; i++) pinch *= pinchZoomFactor(-2, 0)
assert.ok(near(pinch, Math.exp(0.4)), `small pinch gave ${pinch}`)
assert.ok(pinch < 1.6, "a small pinch stays small")
// Pinching in and back out the same amount lands where it started.
let back = 1
for (let i = 0; i < 15; i++) back *= pinchZoomFactor(-3, 0)
for (let i = 0; i < 15; i++) back *= pinchZoomFactor(3, 0)
assert.ok(near(back, 1), "in and out again returns to the start")
// One mouse-wheel click (100px) is a gentle step, not a jump.
assert.ok(near(pinchZoomFactor(-100, 0), Math.exp(0.25)), "one wheel click is about 28%")
// Firefox's line mode and page mode are capped the same way.
assert.ok(near(pinchZoomFactor(-3, 1), Math.exp(0.25)))
assert.ok(near(pinchZoomFactor(1, 2), Math.exp(-0.25)))

console.log("previewLayout: all checks passed")
