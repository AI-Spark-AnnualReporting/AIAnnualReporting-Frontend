"use client"

/**
 * The slim strip under the chat's header: how much of the Design kit is ready,
 * as six small segments in Design Buddy's order. Pressing it opens the kit at
 * the next thing to do. Buddy never lists what's missing; this shows it instead.
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §2
 */

import type { KitRowKey } from "@/lib/api/customDesign"
import type { KitProgress, StripTone } from "@/lib/designChat"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"

const NAMES: Record<KitRowKey, string> = {
  report_content: "Report content", brand_guideline: "Brand guideline", brief: "Design brief",
  fonts: "Fonts", last_year_report: "Last year's report", references: "References",
}

const COLOUR: Record<StripTone, string> = {
  ready: "bg-emerald-500", skipped: "bg-slate-300", working: "bg-brand", failed: "bg-red-400", part: "bg-brand/40", missing: "bg-slate-200",
}

const WORDS: Record<StripTone, string> = {
  ready: "ready", skipped: "skipped", working: "working", failed: "needs another try", part: "partly there", missing: "not added",
}

/** The strip. `onOpen` gets the next row to do (null when all are done). */
export function KitStrip({ progress, onOpen }: { progress: KitProgress; onOpen: (row: KitRowKey | null) => void }) {
  const all = progress.done === progress.total
  return (
    <button type="button" onClick={() => onOpen(progress.next)}
      aria-label={`Design kit: ${progress.done} of ${progress.total} ready. ${progress.tones.map((row) => `${NAMES[row.key]}: ${WORDS[row.tone]}`).join(", ")}. Open the kit.`}
      className={cn(styles.press, "group mx-4 mb-3 block rounded-[12px] px-2.5 py-2 text-start hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-semibold text-slate-700">Design kit</span>
        <span className={cn("text-[11.5px] font-medium tabular-nums", all ? "text-emerald-600" : "text-slate-500")}>
          {all ? "All ready" : `${progress.done} of ${progress.total} ready`}
        </span>
      </span>
      <span aria-hidden className="mt-1.5 grid grid-cols-6 gap-1">
        {progress.tones.map((row) => (
          <span key={row.key} title={`${NAMES[row.key]}: ${WORDS[row.tone]}`}
            className={cn(styles.stripPart, row.tone === "working" && styles.sending, "h-1.5 rounded-full", COLOUR[row.tone])} />
        ))}
      </span>
    </button>
  )
}
