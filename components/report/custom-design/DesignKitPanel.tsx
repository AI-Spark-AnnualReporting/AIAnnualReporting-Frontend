"use client"

/**
 * The Design kit: what the design team needs, on the right of the pages.
 * Slice B1: only the brand guideline works; the other rows are shown, quietly.
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { BookOpen, FileText, ImageIcon, Layers, PanelRightClose, Type, type LucideIcon } from "lucide-react"

import { brandRowOf, useDesignKit } from "@/hooks/useDesignKit"
import type { KitRowKey } from "@/lib/api/customDesign"
import { cn } from "@/lib/utils"

import { BrandGuidelineItem } from "./BrandGuidelineItem"
import styles from "./custom-design.module.css"

const ROW_ICONS: Record<KitRowKey, LucideIcon> = {
  brand_guideline: BookOpen,
  fonts: Type,
  last_year_report: Layers,
  references: ImageIcon,
  brief: FileText,
  report_content: FileText,
}

interface DesignKitPanelProps {
  cycleId: string
  open: boolean
  onHide: () => void
  onOpenBoard: () => void
}

/**
 * The kit panel.
 *
 * @param props see DesignKitPanelProps
 */
export function DesignKitPanel({ cycleId, open, onHide, onOpenBoard }: DesignKitPanelProps) {
  const kit = useDesignKit(cycleId)
  const brand = brandRowOf(kit.data)
  const others = (kit.data?.rows ?? []).filter((r) => r.key !== "brand_guideline")

  return (
    <aside
      aria-label="Design kit"
      aria-hidden={!open}
      inert={!open}
      className={cn(styles.kit, !open && styles.kitHidden, "relative z-20 flex h-full shrink-0 flex-col border-s border-slate-200/80 bg-[#f6f7f9]")}
    >
      <header className="flex shrink-0 items-center gap-2 px-4 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Design kit</h2>
          <p className="text-[12px] font-medium leading-tight text-slate-500">What your design team works from</p>
        </div>
        <button
          type="button"
          onClick={onHide}
          aria-label="Hide the design kit"
          title="Hide the design kit"
          className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-200/70 hover:text-slate-900")}
        >
          <PanelRightClose className="h-[18px] w-[18px]" />
        </button>
      </header>
      <div aria-hidden className="h-px shrink-0 bg-slate-200/80" />

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {kit.isLoading && <p className="px-1 text-[12px] text-slate-400">Loading your kit…</p>}
        {kit.isError && (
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
    </aside>
  )
}
