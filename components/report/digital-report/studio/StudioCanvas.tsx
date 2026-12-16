"use client"

/**
 * The design studio's canvas: the website (or the Pages editor) as a sheet
 * floating on the studio's background, with its tools in a translucent
 * capsule over it.
 *
 * The website arrives as ONE self-contained HTML document, shown in a
 * sandboxed iframe (scripts run, nothing else: no same-origin, so it can't
 * reach the app, its cookies or its storage).
 *
 * Rebuilds never flash: the new website loads in a second, hidden frame; when
 * it says "ready", the canvas puts it on the page and scroll position the PM
 * was reading, turns Select mode and the selection back on, and only then
 * fades it in over the old one.
 *
 * Messages: only messages whose SOURCE is the newest frame are read
 * (lib/digitalReport, readFrameMessage checks their shape too). The canvas
 * answers with "pick-mode", "select", "restore" and "design".
 *
 * Instant options (2026-12-15): the design to show goes to every website as
 * a "design" message the moment it changes, with only the parts each
 * website can switch by itself (instantSwitches), and again when a new
 * website is revealed. The website switches its styles at once; nothing is
 * reloaded.
 *
 * Keeping the PM's place (2026-12-16): the website reports the piece on its
 * reading line with every scroll, and a rebuilt website is asked to put that
 * same piece back at the same spot ("restore"). Opening a topic asks the
 * website to bring a piece of that part into view ("show").
 *
 * Plans: Centriton/.claude/plans/digital-report-design-studio.md,
 * digital-report-studio-speed.md, digital-report-studio-keep-place.md
 */

import {
  AlertCircle, Info, Loader2, MousePointerClick, PanelRightClose, PanelRightOpen, RefreshCw, Sparkles,
} from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { SitemapWorkspace } from "@/components/report/web/SitemapWorkspace"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { SitemapDraft } from "@/hooks/useWebSitemap"
import type { DesignCatalogue, DesignPartKey, DigitalReportPreview, SiteDesign } from "@/lib/api/digitalReport"
import { countsSummary, readFrameMessage, type ReadingAnchor } from "@/lib/digitalReport"
import { instantSwitches } from "@/lib/digitalReportStudio"
import { cn } from "@/lib/utils"

import styles from "./studio.module.css"

/**
 * One message for the website(s) on screen while the AI designer works (a
 * finished part, the parts still pending), numbered from 1 in each run.
 */
export interface LiveMessage {
  id: number
  message: Record<string, unknown>
}

/** What the studio is making right now. */
export type StudioWork = "first" | "suggest" | "update" | "assistant" | null

interface StudioCanvasProps {
  tab: "website" | "pages"
  preview: DigitalReportPreview | null
  /** The number of the request the preview answered (a new number = a new website). */
  sequence: number | null
  work: StudioWork
  errorText: string | null
  onRetry: () => void
  pagesOutdated: boolean
  /** Rebuild: the website again, from a fresh read of the report. */
  onRebuild: () => void
  /** "Show them": the website with the PM's new pages. */
  onShowPages: () => void
  /** Which options are instant (null: none, every change rebuilds). */
  catalogue: DesignCatalogue | null
  /** The design to show now (shownDesign); its instant parts are switched on every website at once. */
  shownDesign: SiteDesign | null
  /** Bring a piece of this part into view on the website (a new id = a new request). */
  showRequest: { part: DesignPartKey; id: number } | null
  /** The AI designer's live messages of the current run (each website gets every one, once). */
  liveMessages: LiveMessage[]
  picking: boolean
  onPickingChange: (on: boolean) => void
  /** The selected piece ("scene:<id>", "part:cover"…), or null. */
  target: string | null
  onPick: (target: string, label: string) => void
  onPickCancel: () => void
  /** After an edit, the website opened on this block (its id may have changed). */
  onFocusScene: (id: string) => void
  panelOpen: boolean
  onTogglePanel: () => void
  sitemap: SitemapDraft
  /** Shown before there is any website (the first visit). */
  emptyState: ReactNode
}

/** One frame: a website being loaded, or the one on screen. */
interface FrameSlot {
  key: number
  html: string
  shown: boolean
  /** The design its page was built from: which style switches it can take. */
  design: SiteDesign | null
}

/** Where the PM is reading, to come back there after a rebuild. */
interface View {
  page: string | null
  /** The share of the page scrolled: the fallback when the piece is gone. */
  ratio: number
  /** The piece on the reading line (null from a website built before 2026-12-16). */
  anchor: ReadingAnchor | null
}

/** A frame shows anyway after this long, even if its script never says "ready". */
const READY_FALLBACK_MS = 6000

/** The look shared by the capsule's buttons. */
const CAPSULE_BUTTON = cn(
  styles.press,
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
  "hover:bg-slate-900/[0.06] disabled:pointer-events-none disabled:opacity-40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
)

/** Send one message to a frame's website. "*": a sandboxed srcdoc frame has no origin to name. */
function tell(frame: HTMLIFrameElement | undefined, message: Record<string, unknown>) {
  frame?.contentWindow?.postMessage({ source: "digital-report-app", ...message }, "*")
}

/**
 * The canvas.
 *
 * @param props see StudioCanvasProps
 */
export function StudioCanvas(props: StudioCanvasProps) {
  const { tab, preview, sequence, work, errorText, onRetry, pagesOutdated, onRebuild, onShowPages, picking,
    onPickingChange, target, panelOpen, onTogglePanel, sitemap, emptyState, shownDesign, showRequest } = props

  // A new preview gets a new frame (React's "adjust state when a prop changes"
  // pattern: during render, so the old frame never disappears first).
  const [slots, setSlots] = useState<FrameSlot[]>([])
  const [lastSequence, setLastSequence] = useState<number | null>(null)
  if (preview && sequence !== null && sequence !== lastSequence) {
    setLastSequence(sequence)
    setSlots((previous) => [
      ...previous.filter((slot) => slot.shown).slice(-1),
      { key: sequence, html: preview.html, shown: false, design: preview.design },
    ])
  }

  const frames = useRef(new Map<number, HTMLIFrameElement>())
  const view = useRef<View>({ page: null, ratio: 0, anchor: null })
  const newestSlotKey = slots.length ? slots[slots.length - 1].key : null
  const shownSlots = slots.filter((slot) => slot.shown)
  const visibleSlotKey = shownSlots.length ? shownSlots[shownSlots.length - 1].key : null

  // The latest values, for the message listener (it is set up once). Kept
  // after every render, before the browser paints, so a message never sees
  // an older render's values.
  const newestKey = useRef<number | null>(null)
  const visibleKey = useRef<number | null>(null)
  const latest = useRef({ picking, target, props, slots })
  // The last live message each website has had (by frame key): a website that
  // appears during a run is given everything it missed, and nothing twice.
  const liveSent = useRef(new Map<number, number>())

  /** Give one website the AI designer's live messages it hasn't had yet. */
  function tellLive(key: number) {
    const messages = latest.current.props.liveMessages
    const sent = liveSent.current.get(key) ?? 0
    for (const item of messages) {
      if (item.id > sent) tell(frames.current.get(key), item.message)
    }
    if (messages.length) liveSent.current.set(key, messages[messages.length - 1].id)
  }

  /** Switch one website to the design to show now (only the parts it can switch by itself). */
  function tellDesign(slot: FrameSlot) {
    const parts = instantSwitches(latest.current.props.catalogue, slot.design, latest.current.props.shownDesign)
    if (Object.keys(parts).length) tell(frames.current.get(slot.key), { type: "design", parts })
  }

  /** Show a frame that is ready: put it on the PM's page first, then fade it in. */
  function reveal(key: number) {
    const frame = frames.current.get(key)
    tell(frame, { type: "restore", page: view.current.page, ratio: view.current.ratio, anchor: view.current.anchor })
    if (latest.current.picking) tell(frame, { type: "pick-mode", on: true })
    if (latest.current.target) tell(frame, { type: "select", target: latest.current.target })
    // An instant option picked while this website was loading.
    const slot = latest.current.slots.find((item) => item.key === key)
    if (slot) tellDesign(slot)
    tellLive(key)
    // A moment for the restored scroll to paint before the fade.
    window.setTimeout(() => {
      setSlots((previous) => previous.map((slot) => (slot.key === key ? { ...slot, shown: true } : slot)))
    }, 90)
    // Then the old frame goes (after the cross-fade).
    window.setTimeout(() => {
      setSlots((previous) => previous.filter((slot) => slot.key >= key))
    }, 450)
  }
  const revealRef = useRef(reveal)
  useLayoutEffect(() => {
    newestKey.current = newestSlotKey
    visibleKey.current = visibleSlotKey
    latest.current = { picking, target, props, slots }
    revealRef.current = reveal
  })

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      let key: number | null = null
      for (const [slotKey, frame] of frames.current) {
        if (frame.contentWindow !== null && frame.contentWindow === event.source) key = slotKey
      }
      if (key === null) return
      const message = readFrameMessage(event.data)
      if (!message) return
      if (message.type === "ready") {
        revealRef.current(key)
        return
      }
      const current = latest.current.props
      // "focus" comes while the newest website is still loading (hidden).
      if (message.type === "focus") {
        if (key === newestKey.current) current.onFocusScene(message.id)
        return
      }
      // Everything else only from the website the PM can see: a website
      // loading behind it opens on its cover and would otherwise report
      // that as where the PM is reading.
      if (key !== visibleKey.current) return
      if (message.type === "pick") current.onPick(message.target, message.label)
      else if (message.type === "pick-cancel") current.onPickCancel()
      else if (message.type === "page") view.current = { page: message.id, ratio: 0, anchor: null }
      else if (message.type === "scroll") view.current = { page: message.page, ratio: message.ratio, anchor: message.anchor }
    }
    window.addEventListener("message", handleMessage)
    return () => window.removeEventListener("message", handleMessage)
  }, [])

  // A frame whose script never says "ready" still shows, after a while.
  useEffect(() => {
    const waiting = slots.filter((slot) => !slot.shown)
    if (waiting.length === 0) return
    const timer = window.setTimeout(() => {
      for (const slot of waiting) revealRef.current(slot.key)
    }, READY_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [slots])

  // Select mode and the selection follow the studio.
  useEffect(() => {
    if (newestKey.current !== null) tell(frames.current.get(newestKey.current), { type: "pick-mode", on: picking })
  }, [picking])
  useEffect(() => {
    if (newestKey.current !== null) tell(frames.current.get(newestKey.current), { type: "select", target })
  }, [target])

  // The design to show, the moment it changes: every website switches its
  // instant parts at once (one still loading gets it again when revealed).
  const shownKey = shownDesign ? JSON.stringify(shownDesign) : ""
  useEffect(() => {
    // tellDesign reads the latest props through a ref; the key is the trigger.
    for (const slot of latest.current.slots) tellDesign(slot)
  }, [shownKey])

  // The AI designer's live messages: every website gets the new ones at once.
  const liveCount = props.liveMessages.length
  useEffect(() => {
    if (liveCount === 0) {
      liveSent.current.clear()
      return
    }
    // Only websites already on screen: one still loading has no listener yet, and gets
    // everything when it is revealed (reveal → tellLive).
    for (const slot of latest.current.slots) if (slot.shown) tellLive(slot.key)
  }, [liveCount])

  // A topic was opened: the website the PM sees brings a piece of that part into view.
  const showId = showRequest?.id ?? null
  useEffect(() => {
    const request = latest.current.props.showRequest
    if (!request || visibleKey.current === null || latest.current.props.tab !== "website") return
    tell(frames.current.get(visibleKey.current), { type: "show", part: request.part })
  }, [showId])

  const hasWebsite = slots.length > 0
  const bigWork = work === "first" || work === "suggest" || (work !== null && !hasWebsite)
  const smallWork = work !== null && !bigWork

  return (
    <section aria-label="Website preview" className="relative flex min-w-0 flex-1 flex-col p-3">
      <div className={cn(styles.sheet, "relative min-h-0 flex-1 overflow-hidden")}>
        {/* Pages: the sitemap editor, in the same sheet. Kept mounted so its zoom and selection survive. */}
        <div className={cn("absolute inset-0 overflow-auto bg-slate-50", tab !== "pages" && "hidden")}>
          <SitemapWorkspace sitemap={sitemap} />
        </div>

        <div className={cn("absolute inset-0", tab !== "website" && "hidden")}>
          {!hasWebsite && !work && emptyState}
          {slots.map((slot) => (
            <iframe
              key={slot.key}
              ref={(frame) => {
                if (frame) frames.current.set(slot.key, frame)
                else frames.current.delete(slot.key)
              }}
              title="Digital report website"
              srcDoc={slot.html}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              aria-hidden={!slot.shown}
              tabIndex={slot.shown ? 0 : -1}
              className={cn(
                styles.frame,
                slot.shown && styles.frameShown,
                slot.shown && smallWork && slot.key === slots[slots.length - 1].key && styles.frameStale,
              )}
            />
          ))}

          {bigWork && <BuildingCard work={work} overWebsite={hasWebsite} />}
        </div>

        {/* Messages float at the top of the sheet. */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-4">
          {smallWork && (
            <p role="status" className={cn(styles.material, styles.materialize, "pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-slate-700")}>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
              {work === "assistant" ? "Making your change…" : "Updating the website…"}
            </p>
          )}
          {picking && tab === "website" && (
            <p role="status" className={cn(styles.material, styles.materialize, "pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-slate-700")}>
              <MousePointerClick className="h-3.5 w-3.5 text-brand" />
              Click any part of the website to change it
              <kbd className="rounded-md bg-slate-900/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">Esc</kbd>
            </p>
          )}
          {errorText && (
            <div role="alert" className={cn(styles.materialize, "pointer-events-auto flex max-w-xl items-start gap-2 rounded-2xl border border-red-200 bg-red-50/95 px-3.5 py-2 text-[13px] text-red-800 shadow-lg")}>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 flex-1 break-words">{errorText}</p>
              <button type="button" onClick={onRetry} className={cn(styles.press, "shrink-0 rounded-full px-2 text-[12.5px] font-semibold text-red-900 hover:bg-red-100")}>
                Try again
              </button>
            </div>
          )}
          {pagesOutdated && hasWebsite && !work && (
            <div className={cn(styles.material, styles.materialize, "pointer-events-auto flex items-center gap-2 rounded-full py-1 pe-1 ps-3.5 text-[12.5px] font-semibold text-amber-900")}>
              The pages changed.
              <button type="button" onClick={onShowPages} className={cn(CAPSULE_BUTTON, "h-7 bg-white px-2.5 text-[12.5px] shadow-sm")}>
                <RefreshCw className="h-3.5 w-3.5" />
                Show them
              </button>
            </div>
          )}
        </div>

        {/* The panel is hidden: one pill brings it back, from the side it left by. */}
        {!panelOpen && (
          <button type="button" onClick={onTogglePanel}
                  className={cn(styles.material, styles.materialize, CAPSULE_BUTTON, "absolute end-3 top-3 z-20 h-9 px-3.5")}>
            <Sparkles className="h-4 w-4 text-brand" />
            Design
          </button>
        )}

        {/* The tools: one translucent capsule over the website. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4">
          <div role="toolbar" aria-label="Website tools" className={cn(styles.material, styles.materialize, "pointer-events-auto flex items-center gap-0.5 rounded-full p-1")}>
            {tab === "website" && (
              <>
                <button
                  type="button"
                  aria-pressed={picking}
                  onClick={() => onPickingChange(!picking)}
                  disabled={!hasWebsite || work !== null}
                  className={cn(CAPSULE_BUTTON, picking && "bg-brand text-white hover:bg-brand/90")}
                >
                  <MousePointerClick className="h-4 w-4" />
                  {picking ? "Selecting" : "Select"}
                </button>
                <button type="button" onClick={onRebuild} disabled={!hasWebsite || work !== null} className={CAPSULE_BUTTON}
                        title="Build the website again from the latest report">
                  <RefreshCw className="h-4 w-4" />
                  Rebuild
                </button>
                {preview && <NotesButton preview={preview} />}
                <span aria-hidden className="mx-1 h-5 w-px bg-slate-900/10" />
              </>
            )}
            <button
              type="button"
              onClick={onTogglePanel}
              aria-label={panelOpen ? "Hide the design panel" : "Show the design panel"}
              title={panelOpen ? "Hide the design panel" : "Show the design panel"}
              className={cn(CAPSULE_BUTTON, "w-9 justify-center px-0")}
            >
              {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

const BIG_WORK_TEXT: Record<"first" | "suggest" | "update" | "assistant", { title: string; detail: string }> = {
  first: { title: "Building your website…", detail: "Laying out every page of the report. This takes up to a minute." },
  suggest: { title: "Designing your website…", detail: "The AI is choosing fonts, colours, layouts and every block's look." },
  update: { title: "Building your website…", detail: "This takes up to a minute." },
  assistant: { title: "Making your change…", detail: "This takes a few seconds." },
}

/** The card over the canvas while a whole website is being made. */
function BuildingCard({ work, overWebsite }: { work: StudioWork; overWebsite: boolean }) {
  const text = BIG_WORK_TEXT[work ?? "first"]
  return (
    <div className={cn("absolute inset-0 z-10 grid place-items-center", overWebsite ? styles.veil : "bg-slate-50")}>
      <div role="status" aria-live="polite" className={cn(styles.material, styles.materialize, "flex max-w-sm flex-col items-center gap-3 rounded-[22px] px-8 py-7 text-center")}>
        <span className="relative grid h-11 w-11 place-items-center rounded-full bg-brand/10 text-brand">
          {work === "suggest" ? <Sparkles className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin" />}
          {work === "suggest" && <Loader2 aria-hidden className="absolute inset-0 m-auto h-11 w-11 animate-spin text-brand/30" strokeWidth={1} />}
        </span>
        <p className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{text.title}</p>
        <p className="text-[13px] leading-relaxed tracking-[0.005em] text-slate-500">{text.detail}</p>
      </div>
    </div>
  )
}

/** The notes and counts, one click away in a popover that grows from its button. */
function NotesButton({ preview }: { preview: DigitalReportPreview }) {
  const notes = preview.notes
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={CAPSULE_BUTTON} aria-label={notes.length ? `${notes.length} notes about this website` : "About this website"}>
          <Info className="h-4 w-4" />
          {notes.length > 0 && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-500 px-1 text-[11px] font-bold text-white">
              {notes.length}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="center" sideOffset={10} className="w-[22rem] rounded-2xl p-3">
        <p className="px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-400">This website</p>
        <p className="mt-1 px-1 text-[13px] text-slate-700">{countsSummary(preview.counts)}</p>
        {notes.length > 0 ? (
          <ul className="mt-3 space-y-2 border-t border-slate-100 px-1 pt-3">
            {notes.map((note, index) => (
              <li key={index} className="flex gap-2 text-[13px] leading-snug text-slate-700">
                <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span className="min-w-0 break-words">{note}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 border-t border-slate-100 px-1 pt-3 text-[13px] text-slate-500">Nothing to fix. Every section is on the website.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
