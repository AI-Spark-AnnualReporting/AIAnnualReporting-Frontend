"use client"

/**
 * The digital report's "Preview" tab: build the website and look at it.
 *
 * The website arrives as ONE self-contained HTML document and is shown in a
 * sandboxed iframe (scripts run, nothing else). Desktop fills the area; Phone
 * shows it in a 390 x 844 frame, shrunk to fit when the area is short. Full
 * screen covers the whole window with the same sandboxed iframe, inside the
 * app: a new tab would have to load the HTML from a blob or data URL, and
 * that document would share this app's origin and storage.
 *
 * Edit mode (slice 2): every block of the website can be clicked. The website
 * tells the app which block with postMessage; only messages whose SOURCE is
 * one of this screen's own preview frames are read (lib/digitalReport,
 * readFrameMessage). A side panel then offers the block's other looks and
 * moves.
 *
 * Holds only screen state (device, full screen). The preview itself, the
 * calls and the messages come from DigitalReportShell, which keeps this
 * component free of network calls.
 */

import * as DialogPrimitive from "@radix-ui/react-dialog"
import {
  AlertCircle, ArrowDown, ArrowUp, Info, Loader2, Maximize2, Monitor, MonitorPlay, MousePointerClick,
  RefreshCw, RotateCcw, Smartphone, Sparkles, X, type LucideIcon,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { Button } from "@/components/ui/button"
import { useAiStep } from "@/hooks/useAiStep"
import type { DigitalReportPreview as Preview, LayoutEdit, SceneInfo } from "@/lib/api/digitalReport"
import {
  PHONE_BEZEL, PHONE_SIZE, SCENE_TYPE_NAMES, buildButtonLabel, countsSummary, layoutStatusText,
  phoneFrameScale, readFrameMessage, variantDescription, variantName,
} from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

type Device = "desktop" | "phone"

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
  /** Save a layout edit. */
  onEditLayout: (edit: LayoutEdit) => void
  /** There is an AI arrangement to go back to. */
  hasAiLayout: boolean
  /** What went wrong with the last build, in words; null when it didn't fail. */
  errorText: string | null
  /** The Pages tab has edits that are not saved, so the preview can't show them. */
  pagesUnsaved: boolean
  /** The saved pages changed after this preview was built. */
  previewOutdated: boolean
  /** Start a build. */
  onBuild: () => void
  /** Switch to the Pages tab. */
  onOpenPages: () => void
}

/**
 * The Preview tab: a toolbar, any messages, and the website.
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
  hasAiLayout,
  errorText,
  pagesUnsaved,
  previewOutdated,
  onBuild,
  onOpenPages,
}: DigitalReportPreviewProps) {
  const [device, setDevice] = useState<Device>("desktop")
  const [fullScreen, setFullScreen] = useState(false)
  const hasPreview = preview !== null
  const aiStep = useAiStep("annual.digital_report.plan")
  const frames = useFrameMessages(editMode, onSelectScene)
  const scene = editMode && selectedScene && preview ? preview.scenes[selectedScene] ?? null : null

  /** Arrange with AI, asking first when it would replace the PM's own arrangement. */
  function arrange() {
    const replacesEdits = preview?.layout?.made_by === "pm"
    if (replacesEdits && !window.confirm("Arrange with AI replaces the changes you made to the blocks. Continue?")) return
    onArrange()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-white px-5 py-2">
        {/* Before the first build the empty state's own button is the one to
            press; a second identical button up here would only compete. */}
        {(hasPreview || building) && (
          <Button variant="outline" size="sm" className="h-8" onClick={onBuild} disabled={building}>
            {building ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            {buildButtonLabel(hasPreview, building)}
          </Button>
        )}
        {(hasPreview || building) && (
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={arrange}
            disabled={building || aiStep.blocked}
            title={aiStep.reason ?? "The AI picks the best animated look for every part of the report. Uses AI credits."}
          >
            {work === "arrange" ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5 text-indigo-500" />
            )}
            Arrange with AI
          </Button>
        )}
        {hasPreview && (
          <Button
            variant={editMode ? "secondary" : "ghost"}
            size="sm"
            className={cn("h-8", editMode && "ring-1 ring-indigo-300")}
            aria-pressed={editMode}
            onClick={onToggleEdit}
            disabled={building}
            title="Click any block of the website to change its look or move it."
          >
            <MousePointerClick className="mr-1.5 h-3.5 w-3.5" />
            {editMode ? "Editing blocks" : "Edit blocks"}
          </Button>
        )}
        {preview && (
          <span className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">
            {countsSummary(preview.counts)} · {layoutStatusText(preview.layout)}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <DeviceSwitch value={device} onChange={setDevice} />
          <Button
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => setFullScreen(true)}
            disabled={!hasPreview}
            title={hasPreview ? "Fill the whole window. Press Esc to come back." : "Build the preview first"}
          >
            <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
            Full screen
          </Button>
        </div>
      </div>

      <AiCreditsReason step="annual.digital_report.plan" className="mx-5 mb-1" />

      <PreviewMessages
        preview={preview}
        errorText={errorText}
        pagesUnsaved={pagesUnsaved}
        previewOutdated={previewOutdated}
        onOpenPages={onOpenPages}
      />

      <div className="flex min-h-0 flex-1">
        <div className="relative min-h-0 min-w-0 flex-1 bg-slate-100">
          {!preview && !building && <EmptyPreview onBuild={onBuild} />}

          {preview && fullScreen && (
            <div className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground">
              Showing full screen. Press Esc or Close to come back.
            </div>
          )}
          {preview && !fullScreen && device === "desktop" && (
            <SiteFrame html={preview.html} className="h-full w-full" onFrame={frames} />
          )}
          {preview && !fullScreen && device === "phone" && <PhoneStage html={preview.html} onFrame={frames} />}

          {editMode && preview && !scene && !building && (
            <p className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-2 text-xs font-medium text-white shadow-lg">
              Click any block of the website to change its look.
            </p>
          )}

          {building && <BuildingOverlay work={work} />}
        </div>

        {scene && selectedScene && (
          <ScenePanel
            id={selectedScene}
            scene={scene}
            busy={building}
            hasAiLayout={hasAiLayout}
            onEdit={onEditLayout}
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
 * The bars between the toolbar and the website: a failed build, unsaved or
 * newer pages, and the server's notes about the preview.
 */
function PreviewMessages({
  preview,
  errorText,
  pagesUnsaved,
  previewOutdated,
  onOpenPages,
}: {
  preview: Preview | null
  errorText: string | null
  pagesUnsaved: boolean
  previewOutdated: boolean
  onOpenPages: () => void
}) {
  const notes = preview?.notes ?? []
  // Only one of the two "pages" bars: unsaved edits are the more useful thing to say.
  const showOutdated = previewOutdated && !pagesUnsaved

  if (!errorText && !pagesUnsaved && !showOutdated && notes.length === 0) return null

  return (
    <div className="shrink-0 space-y-2 border-b bg-white px-5 py-2.5">
      {errorText && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="min-w-0 flex-1 break-words">
            {errorText}
            {preview && " The last preview that built is shown below."}
          </p>
        </div>
      )}

      {pagesUnsaved && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="min-w-0 flex-1">
            You have unsaved changes in Pages. The preview uses the saved pages, so save them first.
          </p>
          <Button variant="outline" size="sm" className="h-7 bg-white" onClick={onOpenPages}>
            Go to Pages
          </Button>
        </div>
      )}

      {showOutdated && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          The pages were changed after this preview was built. Rebuild to see them.
        </div>
      )}

      {notes.length > 0 && (
        <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950">
          <p className="mb-1 flex items-center gap-1.5 font-medium">
            <Info className="h-3.5 w-3.5 shrink-0" />
            About this preview
          </p>
          {/* Capped, so a long list can't push the website off the screen. */}
          {/* px-5, not ps-5: a right-to-left note puts its bullet on the right. */}
          <ul className="max-h-24 list-disc space-y-0.5 overflow-y-auto px-5">
            {notes.map((note, index) => (
              // dir="auto": a note quoting an Arabic section title reads right to left.
              <li key={index} dir="auto" className="break-words">
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Before the first build: what Build preview does, and the button. */
function EmptyPreview({ onBuild }: { onBuild: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto p-8 text-center">
      <div className="rounded-full bg-white p-4 shadow-sm">
        <MonitorPlay className="h-8 w-8 text-indigo-500" />
      </div>
      <div className="max-w-md space-y-2">
        <h2 className="text-base font-semibold text-slate-900">See the report as a website</h2>
        <p className="text-sm text-muted-foreground">
          Build preview turns the approved report into an animated website, using the saved pages,
          the report&apos;s own words and figures, and its colours and fonts.
        </p>
        <p className="text-sm text-muted-foreground">
          It takes up to a minute. Nothing is published or saved.
        </p>
      </div>
      <Button variant="brand" onClick={onBuild}>
        <MonitorPlay className="mr-1.5 h-4 w-4" />
        Build preview
      </Button>
    </div>
  )
}

/** The overlay's words for each kind of work. */
const WORK_TEXT: Record<Exclude<PreviewWork, null>, { title: string; detail: string }> = {
  build: {
    title: "Building the digital report…",
    detail: "This can take up to a minute: every page of the approved report is laid out.",
  },
  arrange: {
    title: "The AI is arranging the website…",
    detail: "It picks the look of every block (it never changes a word). This can take up to two minutes.",
  },
  edit: {
    title: "Changing the block…",
    detail: "The website is rebuilt with your change. A few seconds.",
  },
}

/** Laid over the preview area while something is being made. */
function BuildingOverlay({ work }: { work: PreviewWork }) {
  const text = WORK_TEXT[work ?? "build"]
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 p-8 text-center backdrop-blur-[1px]"
    >
      <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      <p className="text-sm font-medium text-slate-900">{text.title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{text.detail}</p>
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

/**
 * The look picker for one block (edit mode): its other looks, moves, and resets.
 */
function ScenePanel({
  id,
  scene,
  busy,
  hasAiLayout,
  onEdit,
  onClose,
}: {
  id: string
  scene: SceneInfo
  busy: boolean
  hasAiLayout: boolean
  onEdit: (edit: LayoutEdit) => void
  onClose: () => void
}) {
  /** Back to the AI's or the standard arrangement, after asking. */
  function reset(to: "ai" | "rules") {
    const words = to === "ai" ? "the AI's arrangement" : "the standard arrangement"
    if (!window.confirm(`Go back to ${words}? Your changes to the blocks are lost.`)) return
    onEdit({ action: "reset", to })
  }

  return (
    <aside
      aria-label="Change this block"
      className="flex w-[22rem] max-w-[45vw] shrink-0 flex-col border-l bg-white"
    >
      <div className="flex items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
            {SCENE_TYPE_NAMES[scene.type]}
          </p>
          <p dir="auto" className="mt-0.5 line-clamp-2 break-words text-sm font-medium text-slate-900">
            {scene.label}
          </p>
          <p dir="auto" className="mt-0.5 truncate text-xs text-muted-foreground">
            {scene.page}
            {scene.section && scene.section !== scene.page ? ` · ${scene.section}` : ""}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Close" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-700">Look</h3>
          <div role="radiogroup" aria-label="Look" className="space-y-2">
            {scene.variants.map((variant) => {
              const current = variant === scene.variant
              return (
                <button
                  key={variant}
                  type="button"
                  role="radio"
                  aria-checked={current}
                  disabled={busy || current}
                  onClick={() => onEdit({ action: "variant", scene: id, variant })}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                    current
                      ? "border-indigo-400 bg-indigo-50 ring-1 ring-indigo-200"
                      : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50 disabled:opacity-60",
                  )}
                >
                  <span className="block text-sm font-medium text-slate-900">
                    {variantName(scene.type, variant)}
                    {current && <span className="ml-2 text-xs font-normal text-indigo-600">Current</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {variantDescription(scene.type, variant)}
                  </span>
                </button>
              )
            })}
          </div>
          {scene.variants.length === 1 && (
            <p className="mt-2 text-xs text-muted-foreground">This kind of block has one look.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-700">Position</h3>
          {scene.fixed_order ? (
            <p className="text-xs text-muted-foreground">
              This section is shown from its text, so its blocks keep the report&apos;s order.
            </p>
          ) : (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 flex-1"
                disabled={busy || !scene.can_move_up}
                onClick={() => onEdit({ action: "move", scene: id, direction: "up" })}
              >
                <ArrowUp className="mr-1.5 h-3.5 w-3.5" />
                Move up
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 flex-1"
                disabled={busy || !scene.can_move_down}
                onClick={() => onEdit({ action: "move", scene: id, direction: "down" })}
              >
                <ArrowDown className="mr-1.5 h-3.5 w-3.5" />
                Move down
              </Button>
            </div>
          )}
          {!scene.fixed_order && (
            <p className="mt-2 text-xs text-muted-foreground">
              Text always stays in the report&apos;s order; other blocks can move between it.
            </p>
          )}
        </section>
      </div>

      <div className="space-y-1.5 border-t px-4 py-3">
        {hasAiLayout && (
          <Button variant="ghost" size="sm" className="h-8 w-full justify-start" disabled={busy} onClick={() => reset("ai")}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Back to the AI&apos;s arrangement
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-8 w-full justify-start" disabled={busy} onClick={() => reset("rules")}>
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Back to the standard arrangement
        </Button>
      </div>
    </aside>
  )
}

/** The Desktop | Phone switch. */
function DeviceSwitch({ value, onChange }: { value: Device; onChange: (next: Device) => void }) {
  return (
    <div
      role="group"
      aria-label="Preview size"
      className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100 p-0.5"
    >
      <DeviceButton
        label="Desktop"
        icon={Monitor}
        pressed={value === "desktop"}
        title="As wide as this area"
        onClick={() => onChange("desktop")}
      />
      <DeviceButton
        label="Phone"
        icon={Smartphone}
        pressed={value === "phone"}
        title={`${PHONE_SIZE.width} × ${PHONE_SIZE.height}, like a modern phone`}
        onClick={() => onChange("phone")}
      />
    </div>
  )
}

/** One segment of the device switch (styled like Create Design's page-format switch). */
function DeviceButton({
  label,
  icon: Icon,
  pressed,
  title,
  onClick,
}: {
  label: string
  icon: LucideIcon
  pressed: boolean
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded px-2.5 text-[12px] font-medium transition-colors",
        pressed
          ? "bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200"
          : "text-slate-600 hover:text-slate-900",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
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
 * The website at phone size, in a phone-shaped frame centred in the area.
 *
 * The site inside always gets the full 390 px width (that is what the phone
 * view is for); when the area is shorter or narrower than the phone, the
 * whole frame is scaled down as a picture so all of it stays in view.
 */
function PhoneStage({ html, onFrame }: { html: string; onFrame?: FrameRegister }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState({ width: 0, height: 0 })

  // Re-fit whenever the area changes size (window resize, messages appearing).
  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setStage({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const scale = phoneFrameScale(stage.width, stage.height)
  const frameWidth = PHONE_SIZE.width + 2 * PHONE_BEZEL
  const frameHeight = PHONE_SIZE.height + 2 * PHONE_BEZEL

  return (
    <div ref={stageRef} className="absolute inset-0 overflow-auto">
      {/* p-6 is STAGE_PADDING (24 px), which phoneFrameScale leaves free. */}
      <div className="flex min-h-full min-w-full items-center justify-center p-6">
        {/* Takes the SCALED size in the layout; the frame inside is drawn at
            full size and shrunk with a transform, which doesn't affect layout. */}
        <div className="shrink-0" style={{ width: frameWidth * scale, height: frameHeight * scale }}>
          <div
            className="rounded-[44px] bg-slate-900 shadow-2xl"
            style={{
              width: frameWidth,
              height: frameHeight,
              padding: PHONE_BEZEL,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            <SiteFrame html={html} className="h-full w-full rounded-[34px]" onFrame={onFrame} />
          </div>
        </div>
      </div>
    </div>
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
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-semibold">
              Digital report preview
            </DialogPrimitive.Title>
            <span className="hidden text-xs text-white/60 sm:inline">Press Esc to close</span>
            <DialogPrimitive.Close asChild>
              <Button variant="secondary" size="sm" className="h-8">
                <X className="mr-1 h-3.5 w-3.5" />
                Close
              </Button>
            </DialogPrimitive.Close>
          </div>
          <SiteFrame html={html} className="min-h-0 w-full flex-1" onFrame={onFrame} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
