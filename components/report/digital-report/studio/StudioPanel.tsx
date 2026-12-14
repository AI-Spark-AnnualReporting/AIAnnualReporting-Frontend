"use client"

/**
 * The design studio's panel (right side): the header (back, title, save
 * status, Undo all / Save / Download), the Website | Pages switch, and the
 * conversation below them.
 *
 * Solid, not translucent: it holds reading and typing, and the website's own
 * colours must never show through it. It slides out to the right and comes
 * back the same way; while hidden, the canvas has the room.
 *
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import { ArrowLeft, Check, Download, Loader2, PanelRightClose, RotateCcw } from "lucide-react"
import type { ReactNode } from "react"

import { HintTooltip } from "@/components/ui/hint-tooltip"
import type { SaveState } from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

import styles from "./studio.module.css"

interface StudioPanelProps {
  open: boolean
  onHide: () => void
  cycleName: string
  onBack: () => void
  saveState: SaveState
  saveText: string
  saving: boolean
  canSave: boolean
  onSave: () => void
  /** Why Download waits, or null when it can be used. */
  downloadBlocked: string | null
  downloading: boolean
  onDownload: () => void
  canUndoAll: boolean
  onUndoAll: () => void
  busy: boolean
  tab: "website" | "pages"
  onTab: (tab: "website" | "pages") => void
  pagesUnsaved: boolean
  /** An error from Save or Download, in words. */
  errorText: string | null
  children: ReactNode
}

/** A round icon button in the header. */
const ICON_BUTTON = cn(
  styles.press,
  "grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-40",
)

/**
 * The panel.
 *
 * @param props see StudioPanelProps
 */
export function StudioPanel(props: StudioPanelProps) {
  const { open, saveState, saving, canSave, downloadBlocked, downloading } = props
  return (
    <aside
      aria-label="Design"
      aria-hidden={!open}
      inert={!open}
      className={cn(styles.panel, !open && styles.panelHidden, "flex h-full shrink-0 flex-col border-s border-slate-200/80 bg-white")}
    >
      <header className="shrink-0 px-3 pb-2.5 pt-3">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={props.onBack} aria-label="Back to Create Design" title="Back to Create Design" className={ICON_BUTTON}>
            <ArrowLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="min-w-0 flex-1 px-0.5">
            <h1 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Digital report</h1>
            {props.cycleName && (
              <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">{props.cycleName}</p>
            )}
          </div>
          <button type="button" onClick={props.onHide} aria-label="Hide the design panel" title="Hide the design panel" className={ICON_BUTTON}>
            <PanelRightClose className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          <p role="status" aria-live="polite" className="flex min-w-0 flex-1 items-center gap-2 px-1.5 text-[12.5px] font-medium tracking-[0.005em] text-slate-600">
            <span aria-hidden className={cn(
              "h-2 w-2 shrink-0 rounded-full transition-colors",
              saveState === "saved" ? "bg-emerald-500" : saveState === "none" ? "bg-slate-300" : "bg-amber-500",
            )} />
            <span className="truncate">{saving ? "Saving…" : props.saveText}</span>
          </p>
          {props.canUndoAll && (
            <HintTooltip text="Undo everything since you last saved">
              <button type="button" onClick={props.onUndoAll} disabled={props.busy} aria-label="Undo all changes since you saved" className={ICON_BUTTON}>
                <RotateCcw className="h-4 w-4" />
              </button>
            </HintTooltip>
          )}
          <HeaderButton filled={canSave} disabled={!canSave} onClick={props.onSave}
                        hint={canSave ? "" : saving ? "Saving…" : "Everything is saved."}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saveState === "saved" ? <Check className="h-4 w-4" /> : null}
            {saveState === "saved" ? "Saved" : "Save"}
          </HeaderButton>
          <HeaderButton filled={downloadBlocked === null} disabled={downloadBlocked !== null || downloading || props.busy}
                        onClick={props.onDownload}
                        hint={downloadBlocked ?? (downloading ? "Making the file…" : "The saved website as one HTML file.")}>
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download
          </HeaderButton>
        </div>

        {props.errorText && (
          <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] leading-snug text-red-800">{props.errorText}</p>
        )}

        <div role="tablist" aria-label="Website or pages" className={cn(styles.segmented, "mt-3")}>
          <span aria-hidden data-tab={props.tab} className={styles.segmentThumb} />
          <SegmentButton active={props.tab === "website"} onClick={() => props.onTab("website")}>Website</SegmentButton>
          <SegmentButton active={props.tab === "pages"} onClick={() => props.onTab("pages")}>
            Pages
            {props.pagesUnsaved && (
              <>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                <span className="sr-only">(unsaved changes)</span>
              </>
            )}
          </SegmentButton>
        </div>
      </header>
      <div className="h-px shrink-0 bg-slate-200/80" />
      {props.children}
    </aside>
  )
}

/** One half of the Website | Pages switch. */
function SegmentButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        styles.press,
        "relative z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold tracking-[0.005em]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        active ? "text-slate-900" : "text-slate-500 hover:text-slate-800",
      )}
    >
      {children}
    </button>
  )
}

/** Save or Download: only one is ever filled (the action that makes sense now). */
function HeaderButton({ filled, disabled, onClick, hint, children }: {
  filled: boolean; disabled: boolean; onClick: () => void; hint: string; children: ReactNode
}) {
  return (
    <HintTooltip text={hint}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          styles.press,
          "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold tracking-[0.005em]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed",
          filled
            ? "bg-brand text-brand-foreground shadow-[0_1px_2px_rgb(15_23_42/0.2)] hover:bg-brand/90"
            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-400",
        )}
      >
        {children}
      </button>
    </HintTooltip>
  )
}
