/**
 * "Light this up": one tiny signal shared by Design Buddy's messages, its buttons
 * and the Show me around tour, and listened to by the screen (which opens the kit
 * or the chat first) and by the kit (which can open the row). No React here.
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §5.3
 */

import type { HighlightTarget } from "@/lib/api/customDesign"

export interface PointAt {
  target: HighlightTarget
  /** Open the kit row too (to show its upload, its progress or its contents). */
  expand?: boolean
}

type Listener = (point: PointAt) => void

const listeners = new Set<Listener>()

/** Light up a kit row or an area of the screen. */
export function pointAt(target: HighlightTarget, expand = false): void {
  for (const listener of [...listeners]) listener({ target, expand })
}

/** Listen for pointAt; returns the way to stop listening. */
export function onPoint(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The kit rows, as Buddy names them. */
export const KIT_ROW_TARGETS = ["brand_guideline", "fonts", "last_year_report", "references", "brief", "report_content"] as const

export function isKitRow(target: HighlightTarget): boolean {
  return (KIT_ROW_TARGETS as readonly string[]).includes(target)
}

/** How long a ring stays before it settles. A display pause, never a limit on work. */
export const RING_FOR_MS = 2600

/**
 * Put the ring on whatever carries data-highlight=target, for RING_FOR_MS. Waits `delay` ms first
 * (the kit or chat may be opening). Does nothing when the element isn't on the page.
 */
export function ringElement(target: HighlightTarget, className: string, delay = 0): void {
  if (typeof document === "undefined") return
  window.setTimeout(() => {
    const element = document.querySelector<HTMLElement>(`[data-highlight="${target}"]`)
    if (!element) return
    element.classList.remove(className)
    // Read layout once so the animation starts again when the same place is pointed at twice.
    void element.offsetWidth
    element.classList.add(className)
    element.scrollIntoView({ block: "nearest", behavior: "smooth" })
    window.setTimeout(() => element.classList.remove(className), RING_FOR_MS)
  }, delay)
}

/** How long the kit takes to open a row before its file picker can be used. */
const ROW_OPENS_MS = 380

/**
 * An upload button in the chat: open the kit at that row and start its own file picker, so the
 * row's checks, progress and errors are the same as when the person uses the kit directly. If the
 * browser refuses to open the picker from here, the row is open and lit, its button one click away.
 */
export function openRowPicker(row: HighlightTarget): void {
  pointAt(row, true)
  if (typeof document === "undefined") return
  window.setTimeout(() => {
    document.querySelector<HTMLInputElement>(`[data-highlight="${row}"] input[type="file"]`)?.click()
  }, ROW_OPENS_MS)
}
