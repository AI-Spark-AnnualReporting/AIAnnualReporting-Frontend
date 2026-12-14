"use client"

/**
 * The digital report's "Website" tab: the website, with its tools floating
 * over it.
 *
 * The website arrives as ONE self-contained HTML document and is shown in a
 * sandboxed iframe (scripts run, nothing else) that fills the tab. Full
 * screen covers the whole window with the same sandboxed iframe, inside the
 * app: a new tab would have to load the HTML from a blob or data URL, and
 * that document would share this app's origin and storage.
 *
 * Edit mode: every block of the website can be clicked. The website tells
 * the app which block with postMessage; only messages whose SOURCE is one of
 * this screen's own preview frames are read (lib/digitalReport,
 * readFrameMessage). A side panel then offers the block's other looks and
 * moves.
 *
 * Design (Apple design skill): the tools are a translucent capsule over the
 * website instead of opaque bars above it, the notes live one click away in
 * a popover that grows from its button, the block panel enters and leaves
 * from the right, and every control dips the instant it is pressed.
 *
 * Holds only screen state (full screen, the panel's exit). The preview
 * itself, the calls and the messages come from DigitalReportShell.
 */

import * as DialogPrimitive from "@radix-ui/react-dialog"
import {
  AlertCircle, ArrowDown, ArrowUp, Check, Info, Loader2, Maximize2, MonitorPlay, MousePointerClick,
  RefreshCw, RotateCcw, Sparkles, X,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAiStep } from "@/hooks/useAiStep"
import type { DigitalReportPreview as Preview, LayoutEdit, SceneInfo } from "@/lib/api/digitalReport"
import {
  SCENE_TYPE_NAMES, buildButtonLabel, countsSummary, layoutStatusText, readFrameMessage, variantDescription,
  variantName,
} from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

import styles from "./digitalReport.module.css"

/** What is being made right now, for the overlay's words. */
export type PreviewWork = "build" | "arrange" | "edit" | null

interface DigitalReportPreviewProps {
  /** The last preview that built, or null before the first one. */
  preview: Preview | null
  /** Something is being made (a build, an AI arrangement, a layout edit). */
  building: boolean
  /** Which of the three it is. */
  work: PreviewWork
  /** Edit mode: blocks can be picked and changed. */
  editMode: boolean
  /** Turn edit mode on or off (rebuilds the preview). */
  onToggleEdit: () => void
  /** "Arrange with AI". */
  onArrange: () => void
  /** The block picked in edit mode, or null. */
  selectedScene: string | null
  /** A block was picked (or the panel closed, with null). */
  onSelectScene: (id: string | null) => void
  /** One edit of the draft. */
  onEditLayout: (edit: LayoutEdit) => void
  /** "Standard arrangement" (the shell asks first). */
  onResetToStandard: () => void
  /** What went wrong with the last build, in words; null when it didn't fail. */
  errorText: string | null
  /** The pages changed after this preview was built. */
  pagesOutdated: boolean
  /** Nothing has been saved yet: the first build is saved straight away. */
  firstBuild: boolean
  /** Start a build. */
  onBuild: () => void
  /** Switch to the Pages tab. */
  onOpenPages: () => void
}

/** The look shared by every button in the floating capsule. */
const CAPSULE_BUTTON = cn(
  styles.press,
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold tracking-[0.005em] text-slate-800",
  "hover:bg-slate-900/[0.06] disabled:pointer-events-none disabled:opacity-40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
)

/**
 * The Website tab: messages, the website, its floating tools and the block panel.
 *
 * @param props see DigitalReportPreviewProps
 */
export function DigitalReportPreview({
  preview,
  building,
  work,
  editMode,
  onToggleEdit,
  onArrange,
  selectedScene,
  onSelectScene,
  onEditLayout,
  onResetToStandard,
  errorText,
  pagesOutdated,
  firstBuild,
  onBuild,
  onOpenPages,
}: DigitalReportPreviewProps) {
  const [fullScreen, setFullScreen] = useState(false)
  const hasPreview = preview !== null
  const aiStep = useAiStep("annual.digital_report.plan")
  const frames = useFrameMessages(editMode, onSelectScene)
  const scene = editMode && selectedScene && preview ? preview.scenes[selectedScene] ?? null : null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AiCreditsReason step="annual.digital_report.plan" className="mx-5 mb-1" />

      {errorText && (
        <div role="alert" className="flex shrink-0 items-start gap-2 border-b border-red-200 bg-red-50 px-5 py-2 text-[13px] text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1 break-words">
            {errorText}
            {preview && " The last website that built is shown below."}
          </p>
        </div>
      )}

      {pagesOutdated && preview && !building && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-5 py-2 text-[13px] text-amber-900">
          <p className="min-w-0 flex-1">The pages changed. Rebuild to see them on the website.</p>
          <button type="button" onClick={onBuild} className={cn(CAPSULE_BUTTON, "h-8 bg-white text-amber-900 shadow-sm hover:bg-amber-100")}>
            <RefreshCw className="h-3.5 w-3.5" />
            Rebuild
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-h-0 min-w-0 flex-1 bg-slate-100">
          {!preview && !building && (
            <EmptyPreview firstBuild={firstBuild} onBuild={onBuild} onOpenPages={onOpenPages} />
          )}

          {preview && fullScreen && (
            <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-500">
              Showing full screen. Press Esc or Close to come back.
            </div>
          )}
          {preview && !fullScreen && <SiteFrame html={preview.html} className="h-full w-full" onFrame={frames} />}

          {building && <BuildingOverlay work={work} overPreview={hasPreview} />}

          {editMode && preview && !scene && !building && (
            <p
              className={cn(
                styles.materialize,
                "pointer-events-none absolute bottom-[4.75rem] left-1/2 -translate-x-1/2 rounded-full bg-slate-900/85 px-4 py-2",
                "text-[12.5px] font-medium tracking-[0.01em] text-white shadow-lg",
              )}
            >
              Click any block of the website to change its look.
            </p>
          )}

          {hasPreview && (
            <ToolCapsule
              preview={preview}
              building={building}
              work={work}
              editMode={editMode}
              aiBlocked={aiStep.blocked}
              aiReason={aiStep.reason}
              onBuild={onBuild}
              onArrange={onArrange}
              onToggleEdit={onToggleEdit}
              onFullScreen={() => setFullScreen(true)}
            />
          )}
        </div>

        {scene && selectedScene && (
          <ScenePanel
            key={selectedScene}
            id={selectedScene}
            scene={scene}
            busy={building}
            onEdit={onEditLayout}
            onResetToStandard={onResetToStandard}
            onClose={() => onSelectScene(null)}
          />
        )}
      </div>

      {preview && (
        <FullScreenPreview html={preview.html} open={fullScreen} onOpenChange={setFullScreen} onFrame={frames} />
      )}
    </div>
  )
}

/**
 * The website's tools, floating over its bottom edge on a translucent
 * material: Rebuild, Arrange with AI, Edit blocks, the notes, Full screen.
 */
function ToolCapsule({
  preview,
  building,
  work,
  editMode,
  aiBlocked,
  aiReason,
  onBuild,
  onArrange,
  onToggleEdit,
  onFullScreen,
}: {
  preview: Preview
  building: boolean
  work: PreviewWork
  editMode: boolean
  aiBlocked: boolean
  aiReason: string | null
  onBuild: () => void
  onArrange: () => void
  onToggleEdit: () => void
  onFullScreen: () => void
}) {
  return (
    <div
      role="toolbar"
      aria-label="Website tools"
      className={cn(
        styles.material,
        styles.materialize,
        "absolute bottom-4 left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-0.5 rounded-full p-1",
      )}
    >
      <button type="button" className={CAPSULE_BUTTON} onClick={onBuild} disabled={building}>
        {work === "build" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        {buildButtonLabel(true, work === "build")}
      </button>
      <button
        type="button"
        className={CAPSULE_BUTTON}
        onClick={onArrange}
        disabled={building || aiBlocked}
        title={aiReason ?? "The AI picks the best animated look for every block. Uses AI credits."}
      >
        {work === "arrange" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4 text-brand" />
        )}
        Arrange with AI
      </button>
      <button
        type="button"
        aria-pressed={editMode}
        className={cn(CAPSULE_BUTTON, editMode && "bg-slate-900 text-white hover:bg-slate-800")}
        onClick={onToggleEdit}
        disabled={building}
        title="Click any block of the website to change its look or move it."
      >
        <MousePointerClick className="h-4 w-4" />
        {editMode ? "Editing blocks" : "Edit blocks"}
      </button>
      <span aria-hidden className="mx-1 h-5 w-px bg-slate-900/10" />
      <NotesButton preview={preview} />
      <button
        type="button"
        className={cn(CAPSULE_BUTTON, "px-2.5")}
        onClick={onFullScreen}
        aria-label="Full screen"
        title="Fill the whole window. Press Esc to come back."
      >
        <Maximize2 className="h-4 w-4" />
      </button>
    </div>
  )
}

/**
 * "ⓘ" with the number of notes: a popover that grows from the button with
 * what the website holds, who arranged it, and the server's notes.
 */
function NotesButton({ preview }: { preview: Preview }) {
  const notes = preview.notes
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className={cn(CAPSULE_BUTTON, "px-2.5")}
        aria-label={notes.length ? `About this website: ${notes.length} note${notes.length === 1 ? "" : "s"}` : "About this website"}
      >
        <Info className="h-4 w-4" />
        {notes.length > 0 && (
          <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-500 px-1 text-[11px] font-bold leading-none text-white">
            {notes.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="center"
        sideOffset={12}
        className="w-[min(26rem,calc(100vw-2rem))] origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-2xl border-slate-200/80 p-4 shadow-xl"
      >
        <p className="text-[13px] font-semibold tracking-[-0.005em] text-slate-900">About this website</p>
        <p className="mt-1 text-[12.5px] tabular-nums text-slate-600">{countsSummary(preview.counts)}</p>
        <p className="text-[12.5px] text-slate-600">{layoutStatusText(preview.layout)}</p>
        {notes.length > 0 && (
          // Capped, so a long list can't run off the screen. px-4, not ps-4:
          // a right-to-left note puts its bullet on the right.
          <ul className="mt-3 max-h-56 list-disc space-y-1.5 overflow-y-auto border-t border-slate-100 px-4 pt-3 text-[12.5px] leading-snug text-slate-700">
            {notes.map((note, index) => (
              // dir="auto": a note quoting an Arabic section title reads right to left.
              <li key={index} dir="auto" className="break-words">
                {note}
              </li>
            ))}
          </ul>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Before anything is saved, or while the saved website loads: what Build does, and the button. */
function EmptyPreview({
  firstBuild,
  onBuild,
  onOpenPages,
}: {
  firstBuild: boolean
  onBuild: () => void
  onOpenPages: () => void
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 overflow-y-auto p-8 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-[20px] bg-white shadow-[0_1px_2px_rgb(15_23_42/0.08),0_8px_24px_-12px_rgb(15_23_42/0.3)]">
        <MonitorPlay className="h-7 w-7 text-brand" />
      </div>
      <div className="max-w-md space-y-2">
        <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.015em] text-slate-900">
          See the report as a website
        </h2>
        <p className="text-[14px] leading-relaxed text-slate-600">
          The approved report becomes an animated website: its own words and figures, its pages,
          its colours and fonts.
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={onBuild}
          className={cn(
            styles.press,
            "inline-flex h-11 items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-semibold text-brand-foreground",
            "shadow-[0_1px_2px_rgb(15_23_42/0.2),0_8px_20px_-10px_rgb(64_64_200/0.6)] hover:bg-brand/90",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2",
          )}
        >
          <MonitorPlay className="h-4 w-4" />
          {buildButtonLabel(false, false)}
        </button>
        <button
          type="button"
          onClick={onOpenPages}
          className="text-[13px] font-medium text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:underline"
        >
          Arrange the pages first
        </button>
      </div>
      <p className="max-w-sm text-[12.5px] text-slate-500">
        {firstBuild
          ? "Takes up to a minute. Your first build is saved straight away, so you can download it."
          : "Takes up to a minute."}
      </p>
    </div>
  )
}

/** The overlay's words for each kind of work. */
const WORK_TEXT: Record<Exclude<PreviewWork, null>, { title: string; detail: string }> = {
  build: {
    title: "Building the website…",
    detail: "Every page of the approved report is laid out. Up to a minute.",
  },
  arrange: {
    title: "The AI is arranging the website…",
    detail: "It picks the look of every block and never changes a word. Up to two minutes.",
  },
  edit: {
    title: "Changing the block…",
    detail: "The website is rebuilt with your change. A few seconds.",
  },
}

/**
 * Laid over the preview area while something is being made: the last
 * website stays visible, blurred and dimmed, under a card that materializes.
 */
function BuildingOverlay({ work, overPreview }: { work: PreviewWork; overPreview: boolean }) {
  const text = WORK_TEXT[work ?? "build"]
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "absolute inset-0 z-30 flex items-center justify-center p-8",
        overPreview ? styles.veil : "bg-slate-100",
      )}
    >
      <div className={cn(styles.material, styles.materialize, "flex max-w-sm flex-col items-center gap-2 rounded-3xl px-8 py-6 text-center")}>
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
        <p className="text-[14px] font-semibold tracking-[-0.005em] text-slate-900">{text.title}</p>
        <p className="text-[12.5px] leading-snug text-slate-600">{text.detail}</p>
      </div>
    </div>
  )
}

/**
 * Listen for the website's "this block was clicked" messages.
 *
 * Returns a callback ref for every preview frame. A message counts only when
 * its source window is one of those frames: the frames are sandboxed (no
 * origin), so the window, not the origin, is what proves who sent it.
 */
function useFrameMessages(editMode: boolean, onSelectScene: (id: string | null) => void) {
  const frames = useRef(new Set<HTMLIFrameElement>())
  const onSelect = useRef(onSelectScene)
  useEffect(() => {
    onSelect.current = onSelectScene
  }, [onSelectScene])

  useEffect(() => {
    if (!editMode) return
    function handleMessage(event: MessageEvent) {
      let fromOurFrame = false
      for (const frame of frames.current) {
        if (frame.contentWindow !== null && frame.contentWindow === event.source) fromOurFrame = true
      }
      if (!fromOurFrame) return
      const message = readFrameMessage(event.data)
      if (message && (message.type === "scene" || message.type === "focus")) onSelect.current(message.id)
    }
    window.addEventListener("message", handleMessage)
    return () => window.removeEventListener("message", handleMessage)
  }, [editMode])

  return useCallback((frame: HTMLIFrameElement | null, previous?: HTMLIFrameElement | null) => {
    if (previous) frames.current.delete(previous)
    if (frame) frames.current.add(frame)
  }, [])
}

/** Registers and unregisters one frame with useFrameMessages. */
type FrameRegister = (frame: HTMLIFrameElement | null, previous?: HTMLIFrameElement | null) => void

/** How long the panel takes to leave (its CSS exit transition), plus a little. */
const PANEL_EXIT_MS = 260

/**
 * The look picker for one block (edit mode): its looks, its position, and a
 * way back to the standard arrangement. Slides in from the right and leaves
 * the same way.
 */
function ScenePanel({
  id,
  scene,
  busy,
  onEdit,
  onResetToStandard,
  onClose,
}: {
  id: string
  scene: SceneInfo
  busy: boolean
  onEdit: (edit: LayoutEdit) => void
  onResetToStandard: () => void
  onClose: () => void
}) {
  const [leaving, setLeaving] = useState(false)
  const [pendingVariant, setPendingVariant] = useState<string | null>(null)
  const looksRef = useRef<HTMLDivElement>(null)

  // Close after the exit transition. A timer, not transitionend: with reduced
  // motion (or a hidden tab) the event may never come.
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(onClose, PANEL_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, onClose])

  /** Pick a look (the website is rebuilt with it). */
  function pickLook(variant: string) {
    setPendingVariant(variant)
    onEdit({ action: "variant", scene: id, variant })
  }

  /** Up/Down move between the looks; Enter or Space picks one (each pick rebuilds the website). */
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    const buttons = Array.from(looksRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])
    const index = buttons.findIndex((button) => button === document.activeElement)
    if (index < 0) return
    event.preventDefault()
    const next = event.key === "ArrowDown" ? Math.min(buttons.length - 1, index + 1) : Math.max(0, index - 1)
    buttons[next].focus()
  }

  return (
    <aside
      aria-label="Change this block"
      data-state={leaving ? "closed" : "open"}
      className={cn(
        styles.panel,
        "flex w-[22rem] max-w-[45vw] shrink-0 flex-col border-l border-slate-200/80 bg-white",
      )}
    >
      <div className="flex items-start gap-2 px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-brand">{SCENE_TYPE_NAMES[scene.type]}</p>
          <p dir="auto" className="mt-1 line-clamp-2 break-words text-[15px] font-semibold leading-snug tracking-[-0.01em] text-slate-900">
            {scene.label}
          </p>
          <p dir="auto" className="mt-0.5 truncate text-[12.5px] text-slate-500">
            {scene.page}
            {scene.section && scene.section !== scene.page ? ` · ${scene.section}` : ""}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={() => setLeaving(true)}
          className={cn(
            styles.press,
            "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-5">
        <section>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">Look</h3>
          <div ref={looksRef} role="group" aria-label="Look" className="space-y-2" onKeyDown={moveFocus}>
            {scene.variants.map((variant) => {
              const current = variant === scene.variant
              const pending = busy && pendingVariant === variant
              return (
                <button
                  key={variant}
                  type="button"
                  aria-pressed={current}
                  disabled={busy || current}
                  onClick={() => pickLook(variant)}
                  className={cn(
                    styles.press,
                    "flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                    current
                      ? "border-brand/40 bg-brand-muted shadow-[inset_0_0_0_1px_rgb(64_64_200/0.15)]"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold tracking-[-0.005em] text-slate-900">
                      {variantName(scene.type, variant)}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-600">
                      {variantDescription(scene.type, variant)}
                    </span>
                  </span>
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center">
                    {pending ? (
                      <Loader2 className="h-4 w-4 animate-spin text-brand" />
                    ) : (
                      <span
                        data-on={current ? "true" : "false"}
                        className={cn(styles.check, "grid h-5 w-5 place-items-center rounded-full bg-brand text-white")}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
          {scene.variants.length === 1 && (
            <p className="mt-2 text-[12.5px] text-slate-500">This block has one look.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">Position</h3>
          {scene.fixed_order ? (
            <p className="text-[12.5px] leading-snug text-slate-500">
              This section is shown from its text, so its blocks keep the report&apos;s order.
            </p>
          ) : (
            <>
              <div role="group" aria-label="Move this block" className="grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1">
                <MoveButton
                  disabled={busy || !scene.can_move_up}
                  onClick={() => onEdit({ action: "move", scene: id, direction: "up" })}
                  icon={<ArrowUp className="h-4 w-4" />}
                >
                  Move up
                </MoveButton>
                <MoveButton
                  disabled={busy || !scene.can_move_down}
                  onClick={() => onEdit({ action: "move", scene: id, direction: "down" })}
                  icon={<ArrowDown className="h-4 w-4" />}
                >
                  Move down
                </MoveButton>
              </div>
              <p className="mt-2 text-[12.5px] leading-snug text-slate-500">
                Text always stays in the report&apos;s order; other blocks can move between it.
              </p>
            </>
          )}
        </section>
      </div>

      <div className="border-t border-slate-100 px-5 py-3">
        <button
          type="button"
          disabled={busy}
          onClick={onResetToStandard}
          className={cn(
            styles.press,
            "inline-flex h-8 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-slate-600",
            "hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Standard arrangement for every block
        </button>
      </div>
    </aside>
  )
}

/** One half of the Move up / Move down control. */
function MoveButton({
  disabled,
  onClick,
  icon,
  children,
}: {
  disabled: boolean
  onClick: () => void
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        styles.press,
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold text-slate-800",
        "hover:bg-white hover:shadow-sm disabled:text-slate-400 disabled:hover:bg-transparent disabled:hover:shadow-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/**
 * The website itself.
 *
 * sandbox="allow-scripts" ONLY. Never add allow-same-origin: together with
 * allow-scripts it would give the report's scripts this app's origin, and
 * with it the login token in localStorage. Without it the page runs in an
 * opaque origin and can't reach the app, its cookies or its storage. No
 * allow-popups or allow-top-navigation either, so it can't open windows or
 * move the app away.
 */
function SiteFrame({ html, className, onFrame }: { html: string; className?: string; onFrame?: FrameRegister }) {
  const registered = useRef<HTMLIFrameElement | null>(null)
  // Tell the message listener which frame this is (and forget it when it goes).
  const setFrame = useCallback(
    (frame: HTMLIFrameElement | null) => {
      onFrame?.(frame, registered.current)
      registered.current = frame
    },
    [onFrame],
  )
  return (
    <iframe
      ref={setFrame}
      title="Digital report preview"
      srcDoc={html}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      className={cn("block border-0 bg-white", className)}
    />
  )
}

/**
 * The website over the whole window, inside the app.
 *
 * A Radix dialog, so Esc closes it, focus stays inside it and the page behind
 * is hidden from screen readers. Esc only reaches the app while focus is on
 * the app's part (the bar on top); once the PM clicks into the website, its
 * keys go to the website, so the Close button is always shown.
 */
function FullScreenPreview({
  html,
  open,
  onOpenChange,
  onFrame,
}: {
  html: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onFrame?: FrameRegister
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[100] flex flex-col bg-slate-950 focus:outline-none"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-2 text-white">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-[0.005em]">
              Digital report
            </DialogPrimitive.Title>
            <span className="hidden text-[12px] text-white/60 sm:inline">Press Esc to close</span>
            <DialogPrimitive.Close
              className={cn(
                styles.press,
                "inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 text-[13px] font-semibold text-white hover:bg-white/25",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
              )}
            >
              <X className="h-3.5 w-3.5" />
              Close
            </DialogPrimitive.Close>
          </div>
          <SiteFrame html={html} className="min-h-0 w-full flex-1" onFrame={onFrame} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
