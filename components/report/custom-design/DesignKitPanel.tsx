"use client"

/**
 * The Design kit, as a Dynamic Island at the top right of the pages.
 *
 * Collapsed: a pill of one icon per kit item, each coloured by its state
 * (grey = not added, pulsing blue = being read, green = ready, red = failed).
 * Click → the pill grows (one spring for width, height and corners) into the
 * full kit; collapse → it shrinks back along the same path.
 * Slice B1: only the brand guideline works; the other rows are shown quietly.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md (Q79 + the user's 2026-12-22 note)
 */

import { BookOpen, FileText, ImageIcon, Layers, Minimize2, Type, type LucideIcon } from "lucide-react"

import { brandRowOf, useDesignKit } from "@/hooks/useDesignKit"
import type { KitRow, KitRowKey } from "@/lib/api/customDesign"
import { kitDotTone } from "@/lib/designKit"
import { cn } from "@/lib/utils"

import { BrandGuidelineItem } from "./BrandGuidelineItem"
import previewStyles from "@/components/report/create-design/preview.module.css"

import styles from "./custom-design.module.css"

const ROW_ICONS: Record<KitRowKey, LucideIcon> = {
  brand_guideline: BookOpen,
  fonts: Type,
  last_year_report: Layers,
  references: ImageIcon,
  brief: FileText,
  report_content: FileText,
}

const TONE_CLASS: Record<ReturnType<typeof kitDotTone>, string> = {
  missing: "text-slate-400",
  working: "text-sky-500",
  ready: "text-emerald-500",
  failed: "text-red-500",
}

interface DesignKitPanelProps {
  cycleId: string
  open: boolean
  onOpen: () => void
  onHide: () => void
  onOpenBoard: () => void
}

/**
 * The kit island.
 *
 * @param props see DesignKitPanelProps
 */
export function DesignKitPanel({ cycleId, open, onOpen, onHide, onOpenBoard }: DesignKitPanelProps) {
  const kit = useDesignKit(cycleId)
  const rows = kit.data?.rows ?? []
  const brand = brandRowOf(kit.data)
  const others = rows.filter((r) => r.key !== "brand_guideline")

  return (
    <div
      className={cn(
        styles.kitIsland, open && styles.kitIslandOpen,
        previewStyles.material, "pointer-events-auto absolute end-3 top-3 z-30 overflow-hidden",
      )}
    >
      {/* Collapsed: the icon pill. Stays mounted so the morph has both ends. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open the design kit: ${rows.map((r) => `${r.label} ${r.state}`).join(", ")}`}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        className={cn(styles.kitPill, "absolute inset-0 flex items-center justify-center gap-1.5 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}
      >
        {rows.map((row) => <KitDot key={row.key} row={row} />)}
      </button>

      {/* Open: the full kit. */}
      <div aria-hidden={!open} inert={!open} className={cn(styles.kitBody, "flex h-full w-[320px] flex-col")}>
        <header className="flex shrink-0 items-center gap-2 px-4 pb-3 pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Design kit</h2>
            <p className="text-[12px] font-medium leading-tight text-slate-500">What your design team works from</p>
          </div>
          <button
            type="button"
            onClick={onHide}
            aria-label="Collapse the design kit"
            title="Collapse"
            className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900")}
          >
            <Minimize2 className="h-4 w-4" />
          </button>
        </header>
        <div aria-hidden className="h-px shrink-0 bg-slate-900/[0.07]" />

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
          {kit.isLoading && <p className="px-1 text-[12px] text-slate-400">Loading your kit…</p>}
          {/* Only when there is nothing to show: a missed check-in mid-read never shows red. */}
          {kit.isError && !kit.data && (
            <p role="alert" className="px-1 text-[12px] text-red-600">
              The design kit couldn&apos;t be loaded. Check your connection; it will try again.
            </p>
          )}
          {brand && <BrandGuidelineItem cycleId={cycleId} row={brand} onOpenBoard={onOpenBoard} />}

          {others.length > 0 && (
            <ul className="space-y-1.5 pt-1" aria-label="Other materials">
              {others.map((row) => {
                const Icon = ROW_ICONS[row.key] ?? FileText
                return (
                  <li key={row.key} className={cn(styles.rowQuiet, "flex items-center gap-3 rounded-2xl px-3 py-2.5")}>
                    <Icon aria-hidden className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 text-[13px] font-medium text-slate-600">{row.label}</span>
                    <span className="text-[11.5px] text-slate-400">Not added</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

/** One kit item in the collapsed pill: its icon, coloured by state. */
function KitDot({ row }: { row: KitRow }) {
  const Icon = ROW_ICONS[row.key] ?? FileText
  const tone = kitDotTone(row.state)
  return (
    <span title={`${row.label}: ${row.state}`} className="relative grid h-7 w-7 place-items-center">
      {tone === "working" && <span aria-hidden className={cn(styles.pulse, "absolute inset-0 rounded-full bg-sky-400/25")} />}
      <Icon aria-hidden className={cn("relative h-[17px] w-[17px]", TONE_CLASS[tone])} strokeWidth={tone === "missing" ? 1.75 : 2.25} />
    </span>
  )
}
