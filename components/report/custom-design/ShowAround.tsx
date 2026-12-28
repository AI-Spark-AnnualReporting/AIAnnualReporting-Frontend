"use client"

/**
 * "Show me around": four stops, each lighting up one part of the screen with one
 * sentence beside it. Only when asked (Buddy's button or the chat's ⋯ menu).
 * Nothing is blocked: the screen is only dimmed a touch and stays usable; Esc or
 * Done ends it, the arrow keys move between stops.
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §5.3
 */

import { X } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import type { HighlightTarget } from "@/lib/api/customDesign"
import { cn } from "@/lib/utils"

import { BuddyMascot } from "./BuddyMascot"
import styles from "./custom-design.module.css"
import { Overlay } from "./Overlay"

interface Stop {
  target: HighlightTarget
  title: string
  text: string
}

const STOPS: Stop[] = [
  { target: "chat", title: "This chat", text: "Talk to Design Buddy here. Ask anything, answer its questions, or press the step it suggests." },
  { target: "kit", title: "Your Design kit", text: "Everything your design team works from. Open any row to add something or see what's there." },
  { target: "pages", title: "Your pages", text: "Your design concept appears here once the kit is ready: six two-page spreads to review." },
  { target: "top_bar", title: "The way back", text: "This takes you back to Create Design. Once your guideline is read, its Brand board opens from up here too." },
]

const CAPTION_WIDTH = 320
const GAP = 14

interface ShowAroundProps {
  open: boolean
  onClose: () => void
  /** Make the part visible first (open the chat or the kit). */
  onPrepare: (target: HighlightTarget) => void
}

/** The tour. */
export function ShowAround({ open, onClose, onPrepare }: ShowAroundProps) {
  const [at, setAt] = useState(0)
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null)
  const next = useRef<HTMLButtonElement | null>(null)
  const stop = STOPS[at]

  const close = useCallback(() => {
    setAt(0)
    setPlace(null)
    onClose()
  }, [onClose])

  // Light up this stop's part, and put the caption where there is room beside it.
  useLayoutEffect(() => {
    if (!open) return
    onPrepare(stop.target)
    let element: HTMLElement | null = null
    const measure = () => {
      element = document.querySelector<HTMLElement>(`[data-highlight="${stop.target}"]`)
      if (!element) return
      element.classList.add(styles.toured)
      setPlace(captionPlace(element.getBoundingClientRect()))
    }
    // The kit or the chat may be sliding open.
    const timer = window.setTimeout(measure, 320)
    window.addEventListener("resize", measure)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("resize", measure)
      element?.classList.remove(styles.toured)
    }
  }, [open, stop.target, onPrepare])

  useEffect(() => {
    if (open && place) next.current?.focus({ preventScroll: true })
  }, [open, place, at])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === "Escape") { event.stopImmediatePropagation(); close() }
      if (event.key === "ArrowRight") setAt((value) => Math.min(STOPS.length - 1, value + 1))
      if (event.key === "ArrowLeft") setAt((value) => Math.max(0, value - 1))
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, close])

  if (!open) return null
  const last = at === STOPS.length - 1
  return (
    <Overlay>
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-slate-900/[0.07]" />
      {place && (
        <div role="dialog" aria-label="A quick look around" key={at}
          className={cn(styles.tourCaption, "fixed rounded-[18px] bg-white p-4")}
          style={{ top: place.top, left: place.left, width: CAPTION_WIDTH }}>
          <div className="flex items-start gap-2.5">
            <BuddyMascot size={24} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold tracking-[-0.01em] text-slate-900">{stop.title}</p>
              <p className="mt-1 text-[13px] leading-[1.5] text-slate-600">{stop.text}</p>
            </div>
            <button type="button" onClick={close} aria-label="End the look around"
              className={cn(styles.press, "grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3.5 flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium tabular-nums text-slate-400">{at + 1} of {STOPS.length}</span>
            <span className="flex items-center gap-1.5">
              {at > 0 && (
                <button type="button" onClick={() => setAt(at - 1)}
                  className={cn(styles.press, "h-8 rounded-full px-3 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>Back</button>
              )}
              <button ref={next} type="button" onClick={() => (last ? close() : setAt(at + 1))}
                className={cn(styles.press, "h-8 rounded-full bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2")}>
                {last ? "Done" : "Next"}
              </button>
            </span>
          </div>
        </div>
      )}
    </Overlay>
  )
}

/** Beside the part where there is room: right, left, below, then above; always inside the window. */
export function captionPlace(rect: DOMRect, width = window.innerWidth, height = window.innerHeight): { top: number; left: number } {
  const captionHeight = 170
  const clampTop = (top: number) => Math.max(12, Math.min(height - captionHeight - 12, top))
  const clampLeft = (left: number) => Math.max(12, Math.min(width - CAPTION_WIDTH - 12, left))
  if (width - rect.right >= CAPTION_WIDTH + GAP * 2 && rect.width < width * 0.6) {
    return { top: clampTop(rect.top + 24), left: rect.right + GAP }
  }
  if (rect.left >= CAPTION_WIDTH + GAP * 2 && rect.width < width * 0.6) {
    return { top: clampTop(rect.top + 24), left: rect.left - CAPTION_WIDTH - GAP }
  }
  if (height - rect.bottom >= captionHeight + GAP) {
    return { top: rect.bottom + GAP, left: clampLeft(rect.left + 12) }
  }
  // A part that fills the screen (the pages): the caption sits inside it, near the top.
  return { top: clampTop(rect.top + 96), left: clampLeft(rect.left + (rect.width - CAPTION_WIDTH) / 2) }
}
