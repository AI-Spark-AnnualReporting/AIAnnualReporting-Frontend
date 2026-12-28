"use client"

/**
 * The Custom Design screen: the chat with Design Buddy on the left, and the
 * design concept's pages on the right. The six spreads are empty placeholders
 * until the directors are built. Buddy can light up any part of the screen
 * (lib/kitHighlight.ts): this screen opens the chat or the kit first. The quick
 * look around (ShowAround.tsx) starts from Buddy's button or the chat's menu.
 *
 * The Brand board opens over the pages at `?view=board`, so the button top left,
 * Esc and the browser's own back button all return to the pages, which stay
 * mounted and keep their place.
 *
 * It looks and moves like the full-screen Preview (same materials, motion and
 * accessibility rules, preview.module.css) but is its own page and shares no
 * data with the Templates side.
 *
 * Plans: Centriton/.claude/plans/custom-design-entry-basic-ui.md, design/design-kit-islands.md and design/design-buddy-welcome.md
 */

import { ChevronLeft } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import styles from "@/components/report/create-design/preview.module.css"
import type { HighlightTarget } from "@/lib/api/customDesign"
import { isKitRow, onPoint, ringElement } from "@/lib/kitHighlight"
import { cn } from "@/lib/utils"

import { brandRowOf, useDesignKit } from "@/hooks/useDesignKit"
import { useDesignTalk } from "@/hooks/useDesignTalk"
import { useKitFiles } from "@/hooks/useKitMaterials"
import { BrandBoard, type BoardTarget, type OpenBoard } from "./BrandBoard"
import { BuddyMascot } from "./BuddyMascot"
import kitStyles from "./custom-design.module.css"
import { DesignChatPanel } from "./DesignChatPanel"
import { DesignKitPanel } from "./DesignKitPanel"
import { OverlayRoot } from "./Overlay"
import { ShowAround } from "./ShowAround"

/** The six two-page spreads of the design concept, in report order. */
const SPREADS: { pages: string; name: string; left: string; right: string }[] = [
  { pages: "1 | 2", name: "Cover", left: "Cover", right: "Inside cover" },
  { pages: "3 | 4", name: "Contents", left: "Contents", right: "Contents" },
  { pages: "5 | 6", name: "Leadership", left: "Chairman's statement", right: "Chairman's statement" },
  { pages: "7 | 8", name: "Content", left: "Report section", right: "Report section" },
  { pages: "9 | 10", name: "Infographics", left: "Key figures", right: "Key figures" },
  { pages: "11 | 12", name: "Financials", left: "Financial statements", right: "Financial statements" },
]

/** Under this width (px) the open kit lies over the widened chat. */
const KIT_COVERS_CHAT_BELOW = 900
/** How long the chat or the kit takes to open before what was pointed at can be lit. */
const OPENS_IN_MS = 340

/**
 * The whole screen.
 *
 * @param cycleId the reporting cycle being designed
 */
export function CustomDesignScreen({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const [chatOpen, setChatOpen] = useState(true)
  const [kitOpen, setKitOpen] = useState(true)
  const pagesRef = useRef<HTMLDivElement | null>(null)
  const [linksPlace, setLinksPlace] = useState<HTMLElement | null>(null)
  const brandReady = brandRowOf(useDesignKit(cycleId).data)?.state === "ready"
  const talk = useDesignTalk(cycleId, brandReady, () => setChatOpen(true))
  const board = useBoardView(
    // The board needs the width, so the kit folds into its pill; it opens again with the pages.
    () => setKitOpen(false),
    () => { talk.stopChoosing(); setKitOpen(true); pagesRef.current?.focus({ preventScroll: true }) },
  )

  // Here, above both: a font can be added from the kit and from the chat.
  const files = useKitFiles(cycleId)
  const boardWaiting = useWhenIdle(brandReady)

  useQuietNextBadge()

  const [touring, setTouring] = useState(false)
  const state = useRef({ chatOpen, kitOpen, boardOpen: board.open, hideBoard: board.hide })
  useEffect(() => { state.current = { chatOpen, kitOpen, boardOpen: board.open, hideBoard: board.hide } })

  /** Make a part of the screen visible: open the chat or the kit, or leave the board. True when something had to open. */
  const reveal = useCallback((target: HighlightTarget) => {
    const now = state.current
    if (target === "chat") {
      if (now.chatOpen) return false
      setChatOpen(true)
      return true
    }
    const wasBoard = now.boardOpen
    if (wasBoard) now.hideBoard()
    if (target === "kit" || isKitRow(target)) {
      if (now.kitOpen && !wasBoard) return false
      setKitOpen(true)
      return true
    }
    return wasBoard
  }, [])

  // Buddy (or the kit strip) points at something: show it, then light it up.
  useEffect(() => onPoint(({ target }) => {
    const opened = reveal(target)
    ringElement(target, kitStyles.pointed, opened ? OPENS_IN_MS : 40)
  }), [reveal])

  /** The board shows the open questions; the chat waits for one to be picked. */
  const chooseQuestion = () => {
    talk.startChoosing()
    board.show("questions")
  }

  /** From the kit, which would cover the chat in a small window. */
  const chooseFonts = (from: HTMLElement) => {
    talk.answerFonts(from)
    if (window.innerWidth < KIT_COVERS_CHAT_BELOW) setKitOpen(false)
  }

  const goBack = () => (board.open ? board.hide() : router.push(`/pm/cycles/${cycleId}/create-design`))

  const showChat = (next: boolean) => {
    setChatOpen(next)
    // The hide button is about to go inert; give focus to the pages so the
    // keyboard keeps working (arrows and space scroll them).
    if (!next) pagesRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className={cn(styles.preview, kitStyles.root, "fixed inset-0 z-40 flex overflow-hidden bg-[#e8eaef]")}>
      <div className={cn(styles.stage, "flex min-w-0 flex-1")}>
        <DesignChatPanel cycleId={cycleId} talk={talk} files={files} onChooseQuestion={chooseQuestion} onOpenBoard={() => board.show()}
          onShowAround={() => setTouring(true)} open={chatOpen} onHide={() => showChat(false)} />

        <main className={cn(kitStyles.centre, "relative min-w-0 flex-1")} aria-label="Design concept">
          <div
            ref={pagesRef}
            tabIndex={-1}
            data-highlight="pages"
            inert={board.open}
            aria-label="Design concept pages"
            // Room at the top so the first spread clears the floating toolbar;
            // after that the pages scroll under it.
            className={cn(kitStyles.pages, board.open && kitStyles.pagesBehind, "absolute inset-0 overflow-auto overscroll-contain px-8 pb-16 pt-[84px] outline-none")}
          >
            <div className="mx-auto w-full max-w-[920px]">
              <EmptyConceptNote />
              <ol className="mt-10 space-y-12" aria-label="Spreads">
                {SPREADS.map((spread) => (
                  <li key={spread.pages}>
                    <p className="mb-2.5 flex items-baseline gap-2 text-[12.5px] font-semibold tracking-[0.005em] text-slate-600">
                      {spread.name}
                      <span className="font-medium tabular-nums text-slate-400">Pages {spread.pages}</span>
                    </p>
                    <div className="grid grid-cols-2 gap-[3px]">
                      <EmptySheet label={spread.left} />
                      <EmptySheet label={spread.right} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Made ready unseen once the guideline is, and kept, so opening it is instant. */}
          {(board.open || boardWaiting) && (
            <div inert={!board.open} className={cn(kitStyles.board, !board.open && kitStyles.boardLeaving, "absolute inset-0")}>
              <BrandBoard cycleId={cycleId} target={board.target} talk={talk} linksPlace={board.open ? linksPlace : null} />
            </div>
          )}

          <div aria-hidden className={styles.edgeTop} />

          {/* Top row: the way back (it names where it goes), where am I, the chat when hidden, and the board's links in the middle of what's left. The kit island sits top right. */}
          <div className={cn(kitStyles.topBar, "pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start gap-2")}>
            <div data-highlight="top_bar" className={cn(styles.material, styles.materialize, "pointer-events-auto flex min-w-0 shrink-0 items-center gap-1 rounded-full py-1 pe-4 ps-1")}>
              <button
                type="button"
                onClick={goBack}
                className={cn(
                  styles.press,
                  "inline-flex h-9 shrink-0 items-center gap-1 rounded-full pe-3 ps-2 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
                  "hover:bg-slate-900/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                )}
              >
                <ChevronLeft aria-hidden className="h-4 w-4" />
                {board.open ? "Pages" : "Create Design"}
              </button>
              <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-slate-900/10" />
              <div className="min-w-0 ps-1">
                <h1 className="truncate text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-slate-900">
                  {board.open ? "Brand board" : "Custom design"}
                </h1>
                <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
                  {board.open ? "From your brand guideline" : "Design concept · draft"}
                </p>
              </div>
            </div>

            {!chatOpen && (
              <button
                type="button"
                onClick={() => showChat(true)}
                aria-label="Show the chat with Design Buddy"
                className={cn(
                  styles.material, styles.materialize, styles.press,
                  "pointer-events-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-full pe-4 ps-2 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
                  "hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                )}
              >
                <BuddyMascot size={28} />
                Design Buddy
              </button>
            )}

            <div ref={setLinksPlace} className={cn(kitStyles.linksPlace, "flex min-w-0 flex-1 justify-center")} />
          </div>

          <DesignKitPanel
            cycleId={cycleId}
            open={kitOpen}
            onOpen={() => setKitOpen(true)}
            onHide={() => setKitOpen(false)}
            onOpenBoard={board.show}
            files={files}
            onChooseFonts={chooseFonts}
          />
        </main>
      </div>
      <OverlayRoot />
      <ShowAround open={touring} onClose={() => setTouring(false)} onPrepare={reveal} />
    </div>
  )
}

/**
 * Next.js puts its round "N" badge over the text box while developing (never in
 * production). Hidden on this screen only; it still shows when there is an error.
 */
function useQuietNextBadge(): void {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return
    const style = document.createElement("style")
    style.textContent = '#devtools-indicator:not(:has([data-error="true"])) { display: none !important; }'
    const hide = () => document.querySelector("nextjs-portal")?.shadowRoot?.append(style)
    hide()
    // The badge can arrive after the screen does.
    const watcher = new MutationObserver(() => { if (!style.isConnected) hide() })
    watcher.observe(document.body, { childList: true })
    return () => {
      watcher.disconnect()
      style.remove()
    }
  }, [])
}

/** True a moment after `ready`, when the browser has nothing better to do. */
function useWhenIdle(ready: boolean): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!ready) return
    // Safari has no requestIdleCallback.
    if (!("requestIdleCallback" in window)) {
      const timer = setTimeout(() => setIdle(true), 600)
      return () => clearTimeout(timer)
    }
    const handle = window.requestIdleCallback(() => setIdle(true), { timeout: 2000 })
    return () => window.cancelIdleCallback(handle)
  }, [ready])
  return ready && idle
}

/**
 * The Brand board as a place of its own in the browser's history.
 *
 * @param onShow runs when the board opens
 * @param onHide runs when the pages are back
 */
function useBoardView(onShow: () => void, onHide: () => void) {
  const pathname = usePathname()
  const open = useSearchParams().get("view") === "board"
  const [target, setTarget] = useState<BoardTarget>({})
  const cameFromPages = useRef(false)
  const actions = useRef({ onShow, onHide })
  useEffect(() => { actions.current = { onShow, onHide } })

  const wasOpen = useRef(false)
  useEffect(() => {
    if (open === wasOpen.current) return
    wasOpen.current = open
    if (open) {
      actions.current.onShow()
      return
    }
    actions.current.onHide()
    cameFromPages.current = false
  }, [open])

  const hide = useCallback(() => {
    // Opened from the pages: go back, so the browser's history has no double steps.
    // Opened by a link or a refresh: there may be nothing to go back to.
    if (cameFromPages.current) window.history.back()
    else window.history.replaceState(null, "", pathname)
  }, [pathname])

  // Esc, unless something on top of the board (a page, the colour picker) or a reply in the chat should close first.
  // Checked on the way down, before that dialog has had the chance to close itself.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || document.querySelector('[role="dialog"], [data-talk]')) return
      hide()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, hide])

  const show: OpenBoard = (section, item) => {
    setTarget({ section, item, glide: open })
    if (open) {
      // Already here: only clear the view, so where it went isn't hidden.
      onShow()
      return
    }
    cameFromPages.current = true
    window.history.pushState(null, "", `${pathname}?view=board`)
  }

  return { open, target, show, hide }
}

/** The note above the empty spreads, saying what will appear and how to start. */
function EmptyConceptNote() {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/70 px-6 py-5 shadow-[0_1px_2px_rgb(15_23_42/0.05)]">
      <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.014em] text-slate-900">
        Your design concept will appear here
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-[13.5px] leading-[1.55] text-slate-500">
        Once your Design kit is ready, your design team drafts six two-page spreads here for you to review:
        cover, contents, leadership, a content section, infographics and financials.
      </p>
    </div>
  )
}

/**
 * One empty A4 portrait page.
 *
 * @param label what this page will hold
 */
function EmptySheet({ label }: { label: string }) {
  return (
    <div className={cn(styles.sheetEmpty, "grid aspect-[210/297] place-items-center p-4")}>
      <span className="text-center text-[12px] font-medium tracking-[0.01em] text-slate-400">{label}</span>
    </div>
  )
}
