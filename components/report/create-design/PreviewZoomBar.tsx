"use client"

/**
 * The preview's floating toolbar: Single | Two pages, the fit buttons, a
 * stepper, and a zoom box you can type into. A frosted capsule the pages
 * scroll under (see preview.module.css).
 *
 * 100% means the page filling the area, so it is exactly the view the preview
 * opens on whatever the window size — and "Fit width" is therefore a reset
 * rather than a separate mode to reason about.
 *
 * The box commits on Enter and on blur, NOT on every keystroke. Clamping per
 * keystroke is what the typography stepper in this repo does, and its own
 * comment records the cost: typing "1" on the way to 150 snaps you to the
 * minimum and you can never get there.
 *
 * Plan: Centriton/.claude/plans/create-design-fullscreen-preview.md
 */

import {
  ChevronDown, Columns2, Maximize2, Minus, MoveHorizontal, Plus, RectangleVertical,
} from "lucide-react"
import { useState, type ReactNode } from "react"

import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import styles from "./preview.module.css"

/** The stops −/+ walk. A flat step is too coarse small and too fine large. */
export const LADDER = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4]
export const MIN_ZOOM = LADDER[0]
export const MAX_ZOOM = LADDER[LADDER.length - 1]

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export const stepZoom = (z: number, dir: 1 | -1) => {
  if (dir === 1) return LADDER.find((s) => s > z + 0.001) ?? MAX_ZOOM
  return [...LADDER].reverse().find((s) => s < z - 0.001) ?? MIN_ZOOM
}

const pct = (z: number) => `${Math.round(z * 100)}%`

/** A round icon button in the toolbar. */
const ICON_BUTTON = cn(
  styles.press,
  "grid h-8 w-8 place-items-center rounded-full text-slate-600 hover:bg-slate-900/[0.06] hover:text-slate-900",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-30",
)

export function PreviewZoomBar({
  zoom,
  onZoom,
  onFitWidth,
  onFitPage,
  twoPages,
  onTwoPages,
}: {
  zoom: number
  onZoom: (z: number) => void
  onFitWidth: () => void
  onFitPage: () => void
  /** Pages side by side, in pairs. Shown only when onTwoPages is given. */
  twoPages?: boolean
  onTwoPages?: (on: boolean) => void
}) {
  const [draft, setDraft] = useState(pct(zoom))
  // The zoom the box last showed. When the zoom changes (buttons, keys,
  // Ctrl-scroll), the box follows it. Done during render, React's pattern for
  // "reset state when a prop changes", not in an effect: this repo's lint
  // forbids setState inside effects. Typed text is not overwritten
  // mid-keystroke because commit happens on Enter or blur, and both of those
  // settle `zoom` first.
  const [shownZoom, setShownZoom] = useState(zoom)
  if (zoom !== shownZoom) {
    setShownZoom(zoom)
    setDraft(pct(zoom))
  }

  const commit = () => {
    const n = parseFloat(draft.replace("%", "").trim())
    // Nonsense reverts rather than resetting to a default — someone who typed
    // rubbish wants their old view back, not 100%.
    if (!Number.isFinite(n) || n <= 0) {
      setDraft(pct(zoom))
      return
    }
    onZoom(clampZoom(n / 100))
  }

  return (
    <div
      role="toolbar"
      aria-label="Page view"
      className={cn(styles.material, styles.materialize, "pointer-events-auto flex items-center gap-0.5 rounded-full p-1")}
    >
      {onTwoPages && (
        <>
          <div role="group" aria-label="Pages at a time" className={cn(styles.segmented, "shrink-0")}>
            <span aria-hidden data-two={twoPages ? "true" : "false"} className={styles.segmentThumb} />
            <SegmentButton active={!twoPages} onClick={() => onTwoPages(false)}
                           icon={<RectangleVertical className="h-3.5 w-3.5" />}>
              Single
            </SegmentButton>
            <SegmentButton active={!!twoPages} onClick={() => onTwoPages(true)}
                           icon={<Columns2 className="h-3.5 w-3.5" />}>
              Two pages
            </SegmentButton>
          </div>
          <Divider />
        </>
      )}

      <ToolbarTip text="Fit width">
        <button type="button" onClick={onFitWidth} aria-label="Fit the page to the width" className={ICON_BUTTON}>
          <MoveHorizontal className="h-4 w-4" />
        </button>
      </ToolbarTip>
      <ToolbarTip text="Fit page">
        <button type="button" onClick={onFitPage} aria-label="Fit a whole page on screen" className={ICON_BUTTON}>
          <Maximize2 className="h-4 w-4" />
        </button>
      </ToolbarTip>

      <Divider />

      <ToolbarTip text="Zoom out">
        <button
          type="button"
          onClick={() => onZoom(stepZoom(zoom, -1))}
          disabled={zoom <= MIN_ZOOM + 0.001}
          aria-label="Zoom out"
          className={ICON_BUTTON}
        >
          <Minus className="h-4 w-4" />
        </button>
      </ToolbarTip>
      <div className="flex items-center">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur()
            if (e.key === "Escape") setDraft(pct(zoom))
            // The panel listens for these on the window; inside the box they
            // belong to the text, not to the view.
            e.stopPropagation()
          }}
          onBlur={commit}
          onFocus={(e) => e.target.select()}
          aria-label="Zoom"
          inputMode="decimal"
          maxLength={6}
          className={cn(
            "h-8 w-[54px] rounded-full bg-transparent text-center text-[12.5px] font-semibold tabular-nums tracking-[0.005em] text-slate-800",
            "outline-none transition-colors hover:bg-slate-900/[0.05] focus:bg-white focus:ring-2 focus:ring-brand/30",
          )}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Zoom presets"
                    className={cn(ICON_BUTTON, "h-8 w-6 rounded-full text-slate-400")}>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="center" sideOffset={10} className="min-w-[150px] rounded-xl p-1">
            <DropdownMenuItem className="rounded-lg text-[13px]" onSelect={onFitWidth}>Fit width</DropdownMenuItem>
            <DropdownMenuItem className="rounded-lg text-[13px]" onSelect={onFitPage}>Fit page</DropdownMenuItem>
            <DropdownMenuSeparator />
            {[0.5, 0.75, 1, 1.5, 2, 3, 4].map((z) => (
              <DropdownMenuItem key={z} className="rounded-lg text-[13px] tabular-nums" onSelect={() => onZoom(z)}>
                {pct(z)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ToolbarTip text="Zoom in">
        <button
          type="button"
          onClick={() => onZoom(stepZoom(zoom, 1))}
          disabled={zoom >= MAX_ZOOM - 0.001}
          aria-label="Zoom in"
          className={ICON_BUTTON}
        >
          <Plus className="h-4 w-4" />
        </button>
      </ToolbarTip>
    </div>
  )
}

/** One half of the Single | Two pages switch. */
function SegmentButton({ active, onClick, icon, children }: {
  active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        styles.press,
        "relative z-10 inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold tracking-[0.005em]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        active ? "text-slate-900" : "text-slate-500 hover:text-slate-800",
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/** A thin line between groups of the toolbar. */
function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-slate-900/10" />
}

/**
 * A small label that appears ABOVE a toolbar button on hover or keyboard
 * focus. Above, because this toolbar sits at the bottom of the screen; the
 * app's HintTooltip opens below and would fall off it. The button carries its
 * own aria-label, so this is for sighted users only.
 */
function ToolbarTip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-md",
          "bg-slate-900/90 px-2 py-1 text-[11.5px] font-medium text-white shadow-lg",
          "opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-hover:delay-300 group-has-[:focus-visible]:opacity-100",
        )}
      >
        {text}
      </span>
    </span>
  )
}
