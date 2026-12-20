/**
 * Layout maths for the Create Design full-screen preview, kept out of the
 * panel so it can be checked without a browser (see previewLayout.test.ts).
 *
 * Plan: Centriton/.claude/plans/create-design-fullscreen-preview.md
 */

/** The space between the two pages in the two-page view, in CSS pixels. */
export const TWO_PAGE_GAP = 16

/** The narrowest a page is ever drawn at 100%, so a tiny window still shows something. */
const MIN_SINGLE_WIDTH = 240
const MIN_TWO_PAGE_WIDTH = 120

/**
 * The width of one page at 100% zoom.
 *
 * As wide as the room allows, never wider than maxWidth. In the two-page view
 * the room is shared by two pages and the gap between them, so 100% still
 * means "the pages fill the area".
 *
 * @param roomWidth the width the pages can use, in CSS pixels
 * @param twoPages true when two pages sit side by side
 * @param maxWidth the widest one page should be at 100%
 * @returns the width of one page, in CSS pixels
 */
export function pageWidthFor(roomWidth: number, twoPages: boolean, maxWidth: number): number {
  if (twoPages) {
    const half = (roomWidth - TWO_PAGE_GAP) / 2
    return Math.max(MIN_TWO_PAGE_WIDTH, Math.min(half, maxWidth))
  }
  return Math.max(MIN_SINGLE_WIDTH, Math.min(roomWidth, maxWidth))
}

/**
 * The width of one row of pages: one page, or two pages and the gap.
 *
 * @param pageWidth the width of one page, zoom included
 * @param twoPages true when two pages sit side by side
 * @returns the row width, in CSS pixels
 */
export function rowWidthFor(pageWidth: number, twoPages: boolean): number {
  if (twoPages) return 2 * pageWidth + TWO_PAGE_GAP
  return pageWidth
}

/**
 * Whether a page sits on the left in the two-page view.
 *
 * Pages pair the way macOS Preview shows them: 1 | 2, 3 | 4, and so on. The
 * first page is NOT pushed to the right on its own (the old book-style view did that).
 *
 * @param index the page's position in the run, counting from 0
 * @returns true for the left page of a pair
 */
export function isLeftPage(index: number): boolean {
  return index % 2 === 0
}

/**
 * Where the middle of the view is, as a share of the whole scroll height.
 *
 * Used to keep your place when the page width changes (the chat panel opening
 * or closing): the pages get taller or shorter, so a fixed scrollTop would land
 * somewhere else.
 *
 * @param scrollTop how far the view is scrolled down
 * @param scrollHeight the full height of what can be scrolled
 * @param viewHeight the height of the visible view
 * @returns a number from 0 (top) to 1 (bottom); exactly 0 when the view is at
 *   the very top, so it stays at the top (the cover stays fully in view)
 */
export function readingPoint(scrollTop: number, scrollHeight: number, viewHeight: number): number {
  if (scrollHeight <= 0 || scrollTop <= 0) return 0
  return (scrollTop + viewHeight / 2) / scrollHeight
}

/**
 * The scrollTop that puts a saved reading point back in the middle of the view.
 *
 * @param point what readingPoint returned before the change
 * @param scrollHeight the full scroll height after the change
 * @param viewHeight the height of the visible view after the change
 * @returns the scrollTop to set, never below 0 (the browser caps the top end)
 */
export function scrollTopForReadingPoint(point: number, scrollHeight: number, viewHeight: number): number {
  return Math.max(0, point * scrollHeight - viewHeight / 2)
}

/** A wheel delta in lines (Firefox's mouse wheel) is about this many pixels. */
const PIXELS_PER_LINE = 16

/**
 * The biggest single wheel step counted, in pixels. A trackpad pinch sends
 * many small steps (a few pixels each), so it is never cut; a mouse wheel
 * click sends one big step (about 100), which this turns into a gentle 28%.
 */
const MAX_WHEEL_STEP = 25

/**
 * How much one Ctrl/Cmd + wheel event zooms by, as a multiplier.
 *
 * On a Mac a trackpad PINCH arrives as a stream of Ctrl + wheel events, and
 * the browser sets each one's deltaY so that exp(-deltaY / 100) is how much
 * the fingers spread or closed. Using exactly that makes the page follow the
 * fingers 1:1, like pinching a photo. (The old code added a fixed 12% for
 * EVERY event, and one small pinch is dozens of events: it flew to 400%.)
 *
 * @param deltaY the wheel event's deltaY (negative = zoom in)
 * @param deltaMode the wheel event's deltaMode: 0 pixels, 1 lines, 2 pages
 * @returns the factor to multiply the zoom by (above 1 zooms in)
 */
export function pinchZoomFactor(deltaY: number, deltaMode: number): number {
  let pixels = deltaY
  if (deltaMode === 1) pixels = deltaY * PIXELS_PER_LINE
  if (deltaMode === 2) pixels = deltaY * MAX_WHEEL_STEP
  const step = Math.max(-MAX_WHEEL_STEP, Math.min(MAX_WHEEL_STEP, pixels))
  return Math.exp(-step / 100)
}
