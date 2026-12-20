"use client"

/**
 * The whole report as a run of pages, in place of the designer.
 *
 * It used to be a dialog capped at 900px floating over a screen whose own
 * preview column is capped at 520px — a small window over a smaller one. Now
 * it takes the pane, the rail collapses behind it, and the page gets the room.
 *
 * It starts where the report starts: the cover, then the contents page, then
 * each section opening on its divider. Those first two come from their own
 * endpoints rather than from the section run, which is why the preview used to
 * begin at section one and quietly disagree with the file.
 *
 * Only pages with a template chosen are rendered — an unchosen page shows a
 * placeholder card rather than quietly falling back to the recommendation,
 * because a preview that invents choices is not a preview of your report.
 *
 * Cache-first, then two renders in flight. Two rather than four because each
 * one is a cold browser launch on the container that also serves real PDF
 * exports.
 *
 * ZOOM RE-RASTERISES rather than magnifying. These pages are PNGs, so scaling
 * one in CSS only makes its pixels bigger; the engine takes a `scale` and the
 * pages someone is actually looking at are re-fetched at the density the
 * screen can show. See scaleFor.
 *
 * FULL SCREEN (2026-12-20): the preview is a full-screen layer over the whole
 * app, like the digital report studio, with floating frosted toolbars the
 * pages scroll under and a chat sidebar on the right (UI only for now, see
 * PreviewChatPanel). It is a Radix dialog so that focus stays inside it, Esc
 * is handled in the right order with the zoom menu, and nothing behind it
 * can scroll. Two pages now pair 1 | 2, 3 | 4 like macOS Preview.
 * Plan: Centriton/.claude/plans/create-design-fullscreen-preview.md
 */

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Loader2, RefreshCw, Sparkles, X } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { annualDesignApi } from "@/lib/api/annual-design"
import type { CycleDesign } from "@/lib/api/createDesign"
import { renderSectionPages } from "@/lib/api/sectionBlocks"
import { customRenderFields, renderTemplateTag } from "@/lib/customTemplate"
import { mapWithConcurrency } from "@/lib/concurrency"
import { cacheKey, evict, getOrRender, peek } from "@/lib/createDesignCache"
import {
  keyForFormat, pageSize, pickedKey, type LandscapeFormat, type Orientation,
} from "@/lib/orientation"
import {
  TWO_PAGE_GAP, isLeftPage, pageWidthFor, pinchZoomFactor, readingPoint, rowWidthFor,
  scrollTopForReadingPoint,
} from "@/lib/previewLayout"
import { isReportGeneratedSection } from "@/lib/section-filters"
import { cn } from "@/lib/utils"

import preview from "./preview.module.css"
import { PreviewChatPanel } from "./PreviewChatPanel"
import { clampZoom, PreviewZoomBar, stepZoom } from "./PreviewZoomBar"

const CONCURRENCY = 2

/** Breathing room kept around the pages at 100%, both sides together. */
const GUTTER = 40

/** How long the leave animation runs (preview.module.css `.stageLeaving`). */
const LEAVE_MS = 180

/**
 * How long to keep the reading place pinned after the chat opens or closes:
 * a little longer than the panel's 380 ms slide, so its last frame is covered.
 */
const KEEP_PLACE_MS = 500

/** As wide as a portrait page is worth showing; past this it is bigger than paper. */
const MAX_FIT_W = 1100

/**
 * The same cap for the page actually on screen. A wider sheet may grow by its
 * width over the portrait width, so it stops at the same type size a portrait
 * page does rather than at a narrower, smaller-print width.
 */
function maxFitWidth(orientation: Orientation, format: LandscapeFormat): number {
  if (orientation === "portrait") return MAX_FIT_W
  const portrait = pageSize("portrait")
  return Math.round((MAX_FIT_W * pageSize(orientation, format).width) / portrait.width)
}

/**
 * What the engine rasterises at by default: 1191px across A4.
 *
 * Fine for a thumbnail, and NOT fine enough for a page shown full width on a
 * Retina screen — that wants 2200 device pixels and gets 1191. The preview has
 * always been soft there, before anyone zoomed anything.
 */
const BASE_SCALE = 2

/**
 * The scale a page needs to look sharp at a given CSS width, rounded up to a
 * whole stop so nudging the zoom does not re-render the world for a difference
 * nobody can see. Capped at 4, which the engine enforces too — the pixmap
 * grows with the square of this number.
 */
const scaleFor = (cssWidth: number, orientation: Orientation, format: LandscapeFormat) => {
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2)
  // The engine's scale multiplies the page's own width in points, which is
  // the long edge on a landscape sheet.
  const needed = (cssWidth * dpr) / pageSize(orientation, format).width
  if (needed <= BASE_SCALE + 0.05) return BASE_SCALE
  return Math.min(4, Math.ceil(needed))
}

interface Page {
  key: string
  caption: string
  /** What to say in the placeholder when nothing has been chosen. */
  missing: string
  templateKey: string | null
  render: (scale?: number) => Promise<string[]>
}

export function PreviewAllPanel({
  cycleId,
  design,
  coverKey,
  tocKey,
  onExit,
  orientation = "portrait",
  format = "a4",
}: {
  cycleId: string
  design: CycleDesign | undefined
  /**
   * The cover in use in the orientation shown. In landscape the parent passes
   * the saved landscape cover (the default when none), never the portrait one.
   */
  coverKey: string | null
  /** The contents design in use in the orientation shown. Same rule as coverKey. */
  tocKey: string | null
  onExit: () => void
  /** Which set of pages to show. */
  orientation?: Orientation
  /** The landscape sheet: A4 or the 16:9 presentation sheet. */
  format?: LandscapeFormat
}) {
  const landscape = orientation === "landscape"
  const coverDesign = coverKey
  const tocDesign = tocKey
  const paper = pageSize(orientation, format)
  const ratio = paper.height / paper.width
  const qc = useQueryClient()
  // One entry per page unit, each holding every sheet that unit produced.
  const [urls, setUrls] = useState<Record<string, string[]>>({})
  const [failed, setFailed] = useState<Record<string, string>>({})
  const [done, setDone] = useState(0)
  // Mounted only while previewing, so the run starts immediately and these
  // initialise rather than being reset by the effect. That leaves the effect
  // with no synchronous setState, which this repo's lint forbids outright.
  const [running, setRunning] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const abort = useRef<AbortController | null>(null)

  // 1 = the page filling the pane, so the opening view is 100% at any window
  // size and "Fit width" is a reset rather than a mode.
  const [zoom, setZoom] = useState(1)
  // The zoom as last set, read by zoomAround. A pinch sends many wheel events
  // between two renders, and the `zoom` state would still hold the old value
  // for all of them.
  const zoomRef = useRef(1)
  // A pinch in progress: the zoom factor gathered since the last frame and
  // where the pointer is. Applied once per frame (see the wheel handler).
  const pinch = useRef({ factor: 1, x: 0, y: 0, frame: 0 })
  // Portrait only: a spread of two landscape sheets is too small to read.
  const [twoPages, setTwoPages] = useState(false)
  const twoUp = twoPages && orientation === "portrait"
  // The chat sidebar starts open and can be hidden.
  const [chatOpen, setChatOpen] = useState(true)
  // Back was pressed: the leave animation is playing, then onExit runs.
  const [leaving, setLeaving] = useState(false)
  const leaveTimer = useRef<number | null>(null)
  // The reading place saved when the chat opens or closes (see showChat).
  const keepPlace = useRef<number | null>(null)
  const keepPlaceTimer = useRef<number | null>(null)
  const [pane, setPane] = useState({ w: 0, h: 0 })
  const scrollRef = useRef<HTMLDivElement | null>(null)
  // The scroll area, ALSO as state. The preview renders through a portal,
  // and the portal only adds its content after the first render — so on
  // mount scrollRef is still empty, and an effect that reads it once never
  // attaches its observer. Effects that need the element depend on this.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const attachScroller = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el
    setScroller(el)
  }, [])
  // Sharper re-renders, deliberately OUT of the shared module cache: that is
  // an LRU of 240 entries holding base64 strings, and a report's worth of 4x
  // pages would be hundreds of megabytes evicting everything else. These die
  // with the preview, which is the right lifetime for them.
  const [sharp, setSharp] = useState<Record<string, string[]>>({})
  const [visible, setVisible] = useState<string[]>([])
  const figures = useRef(new Map<string, HTMLElement>())
  // Sharp renders already asked for. Scrolling re-fires the observer, which
  // restarts the queue below — without this the restart re-requests a page
  // whose render is still in flight, and every one of those is a cold browser
  // launch thrown away.
  const asked = useRef(new Set<string>())

  // Two pages share the pane (and the gap between them), so 100% still means "fill it".
  const baseW = pageWidthFor(pane.w - GUTTER, twoUp, maxFitWidth(orientation, format))
  const pageW = pane.w ? baseW * zoom : 0
  const pageH = pageW * ratio
  const rowW = rowWidthFor(pageW, twoUp)
  const wantScale = scaleFor(pageW, orientation, format)

  useEffect(() => {
    if (!scroller) return
    const ro = new ResizeObserver(([entry]) => {
      setPane({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    ro.observe(scroller)
    return () => ro.disconnect()
  }, [scroller])

  // Keep my place while the chat panel slides: the pages change width every
  // frame of the slide, so they get taller or shorter, and a fixed scrollTop
  // would drift to another page. Runs after each new width is laid out.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || keepPlace.current === null) return
    el.scrollTop = scrollTopForReadingPoint(keepPlace.current, el.scrollHeight, el.clientHeight)
  }, [pane.w])

  // The two timers must not fire after the preview has gone.
  useEffect(() => {
    return () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
      if (keepPlaceTimer.current !== null) window.clearTimeout(keepPlaceTimer.current)
    }
  }, [])

  const pages: Page[] = [
    // The report's own front matter. Keyed in the same namespace as the
    // section units so one cache serves both, with codes no section can
    // collide with — revokeSection prefix-matches on the code, and no real
    // section_code begins with an underscore.
    {
      key: cacheKey(cycleId, "__cover__", 0, keyForFormat(coverDesign ?? "none", format)),
      caption: "Cover",
      missing: "No cover chosen",
      templateKey: coverDesign,
      // Through the query client, not a bare call: the cover picker caches its
      // preview under this exact key with staleTime Infinity, so a PM who just
      // chose a cover would otherwise pay a second cold browser launch for an
      // image already on screen a moment ago. A sharper scale is its own
      // entry, so it never displaces the one the picker is showing.
      render: (scale) =>
        qc
          .fetchQuery({
            // The scale is appended only when there IS one: at base scale the
            // key must be exactly the picker's five-element key, or this is a
            // different cache entry and the reuse above never happens.
            // keyForFormat: the same as the picker's (see CoverDesignPanel).
            queryKey: ["pm", "cycle", cycleId, "cover-preview",
              keyForFormat(coverDesign as string, format), ...(scale ? [scale] : [])],
            queryFn: () =>
              annualDesignApi.previewCover(cycleId, coverDesign as string, scale),
            staleTime: Infinity,
            retry: false,
          })
          .then((r) => r.pages),
    },
    {
      key: cacheKey(cycleId, "__contents__", 0, keyForFormat(tocDesign ?? "none", format)),
      caption: "Contents",
      missing: "No contents design chosen",
      templateKey: tocDesign,
      render: (scale) =>
        qc
          .fetchQuery({
            // Same five-element shape as the contents picker at base scale —
            // see the note on the cover key above.
            queryKey: ["pm", "cycle", cycleId, "toc-preview",
              keyForFormat(tocDesign as string, format), ...(scale ? [scale] : [])],
            queryFn: () => annualDesignApi.previewToc(cycleId, tocDesign as string, scale),
            staleTime: Infinity,
            retry: false,
          })
          .then((r) => r.pages),
    },
  ]
  const sections = [...(design?.sections ?? [])]
    .filter((s) => s.eligible && !isReportGeneratedSection(s))
    .sort((a, b) => a.order - b.order)
  for (const section of sections) {
    for (const unit of section.design?.units ?? []) {
      // The pick for the orientation on screen. A landscape section without
      // one is listed with a card rather than skipped, because it still
      // prints — in the plain two-column layout, which has no preview here.
      const picked = pickedKey(unit, orientation)
      pages.push({
        key: cacheKey(cycleId, section.section_code, unit.index,
          picked ? renderTemplateTag(picked, unit, orientation, format)
            : keyForFormat("none", format)),
        caption:
          unit.total > 1
            ? `${section.title} · page ${unit.index} of ${unit.total}`
            : section.title,
        missing: landscape
          ? "Plain landscape layout — not previewed here"
          : "No template chosen",
        templateKey: picked,
        render: (scale) =>
          renderSectionPages(cycleId, {
            blocks: unit.blocks,
            title: unit.title,
            eyebrow: section.title,
            running_label: "Annual Report",
            template_key: picked ?? undefined,
            // The same breaks PageRenderPanel sends. Both surfaces write the
            // SAME cache key, so omitting them here meant whichever drew first
            // won and the two could disagree about where a page broke.
            breaks: unit.breaks,
            presentation: format === "presentation",
            scale,
            ...customRenderFields(picked, section.section_code, orientation),
          }).then((r) => r.pages),
      })
    }
  }
  const chosen = pages.filter((p) => p.templateKey)

  // Read the cache DURING render, the way PageRenderPanel does. The pre-warm
  // has usually drawn every section page already, and without this they would
  // all sit behind the cover and the contents page — the two slowest entries,
  // and the first two in the queue — showing spinners for pictures already in
  // memory. The sharp copy replaces the soft one in place when it lands: no
  // spinner, no flash, no reflow. The page simply gets crisp.
  const sheetsFor = (page: Page) =>
    sharp[`${page.key}|s${wantScale}`] ??
    urls[page.key] ??
    (page.templateKey ? peek(page.key) : undefined)

  // Two-page view pairs printed SHEETS, not units: one unit can print several.
  // A unit with nothing drawn yet holds one slot, so pairs shift once when it
  // lands. Pages pair 1 | 2, 3 | 4 like macOS Preview (see isLeftPage); the
  // cover is no longer pushed to the right on its own.
  type Slot = { page: Page; sheet?: string; index: number }
  const slots: Slot[] = []
  if (twoUp) {
    for (const page of pages) {
      const sheets = page.templateKey ? sheetsFor(page) : undefined
      if (sheets) sheets.forEach((sheet, index) => slots.push({ page, sheet, index }))
      else slots.push({ page, index: 0 })
    }
  }

  useEffect(() => {
    const ac = new AbortController()
    abort.current = ac

    void mapWithConcurrency(
      chosen,
      CONCURRENCY,
      async (page) => {
        try {
          const sheets = await getOrRender(page.key, () => page.render())
          setUrls((prev) => ({ ...prev, [page.key]: sheets }))
        } catch (e) {
          // Without this the spinner never stops. The preview has no
          // per-page re-render button of its own, so a failure here used to
          // be a page that simply span forever.
          // readError, not `instanceof Error`: the api client rejects with a
          // plain { error, message } object, so the old check always showed
          // the fallback and never the server's own reason.
          setFailed((prev) => ({
            ...prev,
            [page.key]: readError(e as MutationError, "Could not draw this page."),
          }))
        }
      },
      { signal: ac.signal, onSettled: (n) => setDone(n) },
    ).then(() => setRunning(false))

    return () => ac.abort()
    // chosen is derived from design; keying on the count is enough and keeps
    // this from re-running on every unrelated cache write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen.length, cycleId, attempt])

  // ── which pages are on screen ─────────────────────────────────────────
  // Drives two things at once: the header's "where am I", and which pages are
  // worth re-rendering sharply. A generous margin so a page is ready slightly
  // before it is scrolled to.
  useEffect(() => {
    const root = scroller
    if (!root) return
    // By element, not by key: in two-page view several sheets share a key,
    // and one scrolling off must not hide a sibling still on screen.
    const seen = new Map<Element, string>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const key = (e.target as HTMLElement).dataset.pageKey
          if (!key) continue
          if (e.isIntersecting) seen.set(e.target, key)
          else seen.delete(e.target)
        }
        setVisible([...new Set(seen.values())])
      },
      { root, rootMargin: "200px 0px 200px 0px", threshold: 0.01 },
    )
    figures.current.forEach((el) => io.observe(el))
    return () => io.disconnect()
    // Two-page slots come and go as sheets land and as the view toggles.
  }, [scroller, pages.length, twoUp, slots.length])

  // ── sharpen what is on screen ─────────────────────────────────────────
  useEffect(() => {
    if (wantScale <= BASE_SCALE || !visible.length) return
    const queue = pages.filter(
      (p) =>
        p.templateKey &&
        visible.includes(p.key) &&
        !asked.current.has(`${p.key}|s${wantScale}`),
    )
    if (!queue.length) return
    let cancelled = false

    // One at a time, and never through the shared cache. A sharp render is a
    // cold browser launch; the run above already has two in flight and this
    // must not become a third and a fourth. Re-checked each iteration so
    // scrolling past a page stops paying for it.
    void (async () => {
      for (const page of queue) {
        if (cancelled) return
        const id = `${page.key}|s${wantScale}`
        if (asked.current.has(id)) continue
        asked.current.add(id)
        try {
          const sheets = await page.render(wantScale)
          // Kept even if this effect has since been cancelled: the render was
          // paid for, and the page is very likely still in the run.
          setSharp((prev) => ({ ...prev, [id]: sheets }))
        } catch {
          // An upgrade, never a requirement — the base image is already on
          // screen and stays there. Cleared so a later pass can try again.
          asked.current.delete(id)
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, wantScale, cycleId])

  // ── zoom, anchored so the page does not run away ──────────────────────
  const zoomAround = useCallback(
    (next: number, anchorX?: number, anchorY?: number) => {
      const el = scrollRef.current
      const applied = clampZoom(next)
      if (!el) {
        setZoom(applied)
        return
      }
      // The default anchor is the middle of what you are looking at, so the
      // line being read stays put. Ctrl-scroll passes the pointer instead.
      const ax = anchorX ?? el.clientWidth / 2
      const ay = anchorY ?? el.clientHeight / 2
      const ratio = applied / zoomRef.current
      const left = (el.scrollLeft + ax) * ratio - ax
      const top = (el.scrollTop + ay) * ratio - ay
      zoomRef.current = applied
      setZoom(applied)
      // After the new width has been laid out, or the scroll clamps against
      // the old, smaller scrollWidth.
      requestAnimationFrame(() => {
        el.scrollLeft = left
        el.scrollTop = top
      })
    },
    [],
  )

  const fitWidth = useCallback(() => zoomAround(1), [zoomAround])
  const fitPage = useCallback(() => {
    if (!pane.h || !baseW) return
    // The page, not the page plus its caption and the gap under it.
    const room = pane.h - GUTTER - 26
    zoomAround(clampZoom(room / (baseW * ratio)))
  }, [pane.h, baseW, ratio, zoomAround])

  // Ctrl/Cmd + wheel, and a trackpad PINCH (which the browser sends as
  // Ctrl + wheel). Bound to the element with passive:false: React's onWheel
  // is passive, and preventDefault is the only thing stopping the browser
  // from zooming the whole page instead of this one.
  //
  // The page follows the fingers 1:1 (pinchZoomFactor), not a fixed step per
  // event: one small pinch is dozens of events, and a fixed 12% each sent it
  // to 400%. The events are gathered and applied ONCE PER FRAME, because
  // several can arrive between two frames and the anchoring maths in
  // zoomAround reads the scroll position, which only moves on the next frame.
  useEffect(() => {
    const el = scroller
    if (!el) return
    const gathered = pinch.current
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const box = el.getBoundingClientRect()
      gathered.factor *= pinchZoomFactor(e.deltaY, e.deltaMode)
      gathered.x = e.clientX - box.left
      gathered.y = e.clientY - box.top
      if (gathered.frame) return
      gathered.frame = requestAnimationFrame(() => {
        gathered.frame = 0
        const factor = gathered.factor
        gathered.factor = 1
        zoomAround(zoomRef.current * factor, gathered.x, gathered.y)
      })
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      el.removeEventListener("wheel", onWheel)
      if (gathered.frame) cancelAnimationFrame(gathered.frame)
      gathered.frame = 0
      gathered.factor = 1
    }
  }, [scroller, zoomAround])

  useEffect(() => {
    // On the window, not on a wrapper div, so the keys work wherever focus is
    // in the preview. Esc is NOT handled here any more: the dialog handles it
    // (handleEscape), after the zoom menu has had its turn. The zoom box and
    // the chat box stop their own keys, so typing there never zooms.
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return
      // Deliberately takes the browser's own zoom keys, and only while this
      // panel is mounted.
      if (e.key === "=" || e.key === "+") {
        e.preventDefault()
        zoomAround(stepZoom(zoom, 1))
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault()
        zoomAround(stepZoom(zoom, -1))
      } else if (e.key === "0") {
        e.preventDefault()
        fitWidth()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [zoom, zoomAround, fitWidth])

  /**
   * Back to designing: play the leave animation, then tell the parent.
   * A second press while leaving does nothing.
   */
  const leave = useCallback(() => {
    if (leaveTimer.current !== null) return
    setLeaving(true)
    leaveTimer.current = window.setTimeout(onExit, LEAVE_MS)
  }, [onExit])

  /**
   * Esc closes the preview, except while typing: in the chat box it only
   * leaves the box (the words stay), and in the zoom box it only puts the old
   * value back (the box does that itself).
   *
   * @param event the dialog's Escape event; preventDefault keeps it open
   */
  const handleEscape = (event: KeyboardEvent) => {
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement) {
      event.preventDefault()
      scrollRef.current?.focus({ preventScroll: true })
      return
    }
    if (active instanceof HTMLInputElement) event.preventDefault()
  }

  /**
   * Open or close the chat panel, keeping the page you are reading in view
   * while the pages change width (see the layout effect on pane.w).
   *
   * @param next true to show the panel
   */
  const showChat = (next: boolean) => {
    const el = scrollRef.current
    if (el) keepPlace.current = readingPoint(el.scrollTop, el.scrollHeight, el.clientHeight)
    if (keepPlaceTimer.current !== null) window.clearTimeout(keepPlaceTimer.current)
    keepPlaceTimer.current = window.setTimeout(() => {
      keepPlace.current = null
      keepPlaceTimer.current = null
    }, KEEP_PLACE_MS)
    setChatOpen(next)
    // The hide button is about to go inert; give focus to the pages so the
    // keyboard keeps working (arrows and space scroll them).
    if (!next) scrollRef.current?.focus({ preventScroll: true })
  }

  const retry = (key: string) => {
    evict(key)
    setFailed((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setRunning(true)
    setAttempt((n) => n + 1)
  }

  // What sits under a caption: the sheets, or the card that stands in for them.
  const pageBody = (page: Page, sheets: string[] | undefined, first = 0) =>
    !page.templateKey ? (
      <div
        className="flex items-center justify-center rounded-[3px] border border-dashed border-slate-300 bg-white/60 px-6 text-center text-[13px] font-medium text-slate-400"
        style={{ height: pageH || 260 }}
      >
        {page.missing}
      </div>
    ) : sheets ? (
      <div className="space-y-8">
        {sheets.map((sheet, i) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={i}
            src={sheet}
            alt={`${page.caption}, sheet ${first + i + 1}`}
            // A sharp sheet is a multi-megabyte data URI that
            // decodes to tens of MB. Async keeps that decode off
            // the scroll path; nothing about what is shown moves.
            decoding="async"
            draggable={false}
            className={cn(preview.sheet, "block w-full")}
          />
        ))}
      </div>
    ) : failed[page.key] ? (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-3 rounded-[3px] bg-amber-50 px-6 ring-1 ring-amber-200"
        style={{ height: pageH || 260 }}
      >
        <p className="max-w-sm text-center text-[13px] leading-snug text-amber-900">
          {failed[page.key]}
        </p>
        <button
          type="button"
          onClick={() => retry(page.key)}
          className={cn(
            preview.press,
            "inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-[12.5px] font-semibold text-amber-900 shadow-sm ring-1 ring-amber-200",
            "hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400",
          )}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
      </div>
    ) : (
      // Height reserved from the page ratio, so the run does not
      // jump as pages land — the old fixed 360px did.
      <div
        className={cn(preview.sheet, "flex items-center justify-center")}
        style={{ height: pageH || 360 }}
      >
        <Loader2 className="h-5 w-5 animate-spin text-slate-300" />
      </div>
    )

  const track = (id: string) => (el: HTMLElement | null) => {
    if (el) figures.current.set(id, el)
    else figures.current.delete(id)
  }

  const here = pages.find((p) => visible.includes(p.key))
  const where = here
    ? `${here.caption} · ${pages.indexOf(here) + 1} of ${pages.length}`
    : "Every page you have chosen a template for, in order."

  const caption = (text: string) => (
    <figcaption dir="auto" className="mb-2 truncate px-0.5 text-[12px] font-medium tracking-[0.005em] text-slate-500">
      {text}
    </figcaption>
  )

  return (
    // Always open while mounted: the parent mounts this panel only while
    // previewing. Esc arrives as onOpenChange(false), after handleEscape.
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) leave() }}>
      <DialogPrimitive.Portal>
        {/* Invisible. It is there so the page behind cannot scroll while the
            preview is open (Radix locks scrolling through the overlay). */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Focus the pages, not the first button: arrows and space scroll
          // them straight away, and no focus ring flashes on Back.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            scrollRef.current?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={handleEscape}
          // Nothing is "outside" a full-screen preview. A click on a toast
          // floating over it must never close it.
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(preview.preview, "fixed inset-0 z-40 flex overflow-hidden bg-[#e8eaef] outline-none")}
        >
          <div className={cn(preview.stage, leaving && preview.stageLeaving, "flex min-w-0 flex-1")}>
          <div className="relative min-w-0 flex-1">
            <div
              ref={attachScroller}
              tabIndex={-1}
              aria-label="Report pages"
              // Padding top and bottom so the first and last page clear the
              // floating toolbars; in between, the pages scroll under them.
              className="absolute inset-0 overflow-auto overscroll-contain px-6 pb-[104px] pt-[76px] outline-none"
            >
              <div
                className="mx-auto"
                style={{ width: rowW || undefined }}
                onDoubleClick={() => zoomAround(zoom > 1.5 ? 1 : 2)}
              >
                {pages.length === 0 && (
                  <p className="py-24 text-center text-[14px] font-medium text-slate-500">
                    Nothing to preview yet.
                  </p>
                )}
                {twoUp ? (
                  // One flat grid, not a row per pair: when a unit lands with several
                  // sheets the pairing shifts, and figures in fixed rows would remount
                  // and flash. Here they just flow to the next cell.
                  <div className="grid grid-cols-2 gap-y-8" style={{ columnGap: TWO_PAGE_GAP }}>
                    {slots.map((slot, i) => (
                      <figure
                        key={`${slot.page.key}|${slot.index}`}
                        data-page-key={slot.page.key}
                        ref={track(`${slot.page.key}|${slot.index}`)}
                        className="m-0 min-w-0"
                        style={{ gridColumnStart: isLeftPage(i) ? 1 : 2 }}
                      >
                        {caption(slot.page.caption)}
                        {pageBody(slot.page, slot.sheet ? [slot.sheet] : undefined, slot.index)}
                      </figure>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-8">
                    {pages.map((page) => (
                      <figure
                        key={page.key}
                        data-page-key={page.key}
                        ref={track(page.key)}
                        className="m-0"
                      >
                        {caption(page.caption)}
                        {pageBody(page, sheetsFor(page))}
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* The pages soften where they pass under the toolbars. */}
            <div aria-hidden className={preview.edgeTop} />
            <div aria-hidden className={preview.edgeBottom} />

            {/* Top row: back + where am I, the drawing status, and the way
                back to the assistant when it is hidden. One flex row, so at a
                narrow width the title gives way instead of overlapping. */}
            <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start gap-2">
              <div className={cn(preview.material, preview.materialize, "pointer-events-auto flex min-w-0 items-center gap-1 rounded-full py-1 pe-4 ps-1")}>
                <button
                  type="button"
                  onClick={leave}
                  className={cn(
                    preview.press,
                    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
                    "hover:bg-slate-900/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                  )}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to designing
                </button>
                <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-slate-900/10" />
                <div className="min-w-0 ps-1">
                  <DialogPrimitive.Title className="truncate text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-slate-900">
                    The report as pages
                  </DialogPrimitive.Title>
                  <p dir="auto" className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
                    {where}
                  </p>
                </div>
              </div>

              {running && (
                <div
                  role="status"
                  className={cn(preview.material, preview.materialize, "pointer-events-auto flex h-11 shrink-0 items-center gap-2 rounded-full pe-1.5 ps-3.5 text-[12.5px] font-semibold text-slate-700")}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                  <span className="tabular-nums">Drawing pages {done} of {chosen.length}</span>
                  <button
                    type="button"
                    onClick={() => abort.current?.abort()}
                    className={cn(
                      preview.press,
                      "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-semibold text-slate-600",
                      "hover:bg-slate-900/[0.06] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                    )}
                  >
                    <X className="h-3.5 w-3.5" />
                    Stop
                  </button>
                </div>
              )}

              <div className="flex-1" />

              {!chatOpen && (
                <button
                  type="button"
                  onClick={() => showChat(true)}
                  aria-label="Show the assistant"
                  className={cn(
                    preview.material, preview.materialize, preview.press,
                    "pointer-events-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-full pe-4 ps-2 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
                    "hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                  )}
                >
                  <span aria-hidden className={cn(preview.orb, "grid h-7 w-7 place-items-center rounded-full text-white")}>
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  Assistant
                </button>
              )}
            </div>

            {/* Bottom: the page-view toolbar, centred on the pages. */}
            <div className="pointer-events-none absolute inset-x-3 bottom-4 z-20 flex justify-center">
              <PreviewZoomBar
                zoom={zoom}
                onZoom={(z) => zoomAround(z)}
                onFitWidth={fitWidth}
                onFitPage={fitPage}
                twoPages={twoUp}
                onTwoPages={orientation === "portrait" ? setTwoPages : undefined}
              />
            </div>
          </div>

          <PreviewChatPanel
            open={chatOpen}
            onHide={() => showChat(false)}
            onScreenTitle={here?.caption ?? null}
          />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
