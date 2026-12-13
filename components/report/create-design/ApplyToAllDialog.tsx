"use client"

/**
 * The "Apply to all" popup: which sections get this section's custom design.
 *
 * Every section is listed with a tick box, in report order. Everything
 * starts ticked except sections that look financial (by name, or because
 * they are mostly tables), which carry a small "Financial" tag; a section
 * that can't take a design at all (not prepared, text changed) is greyed out
 * with the reason. Each row says what the section has now, so the PM sees
 * what will be replaced (a section's own custom design is kept in its
 * Earlier versions, and Undo brings everything back).
 *
 * Mounted only while open, so the ticks start fresh every time.
 *
 * Plan: Centriton/.claude/plans/custom-template-apply-to-all.md
 */

import { Loader2, Sparkles } from "lucide-react"
import { useMemo, useState } from "react"

import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import type { CustomPaper, DesignSection } from "@/lib/api/createDesign"
import { applyCandidates, estimateText, tickedCodes } from "@/lib/applyToAll"
import { CUSTOM_TEMPLATE_KEY } from "@/lib/customTemplate"
import { LANDSCAPE_TEMPLATE_SHORT_NAMES, pickedKey, type Orientation } from "@/lib/orientation"
import { isReportGeneratedSection } from "@/lib/section-filters"
import { cn } from "@/lib/utils"

import { TEMPLATE_NAMES } from "./TemplateMini"

/** The paper in words, for the line saying which pages change. */
const PAPER_WORDS: Record<CustomPaper, string> = {
  portrait: "portrait",
  landscape: "A4 landscape",
  presentation: "16:9",
}

/** What a section has now, in the orientation on screen. */
function currentDesignText(section: DesignSection, orientation: Orientation): string {
  const unit = section.design?.units?.[0]
  const key = unit ? pickedKey(unit, orientation) : null
  if (!key) return "Nothing picked yet"
  if (key === CUSTOM_TEMPLATE_KEY) return "Its own custom design (kept in Earlier versions)"
  return `Now: ${TEMPLATE_NAMES[key] ?? LANDSCAPE_TEMPLATE_SHORT_NAMES[key] ?? key}`
}

/** The Start button's words: how many sections it will change. */
function startLabel(starting: boolean, count: number): string {
  if (starting) return "Starting…"
  if (count === 0) return "Apply"
  return `Apply to ${count} section${count === 1 ? "" : "s"}`
}

export function ApplyToAllDialog({
  open,
  onOpenChange,
  sections,
  sourceCode,
  sourceTitle,
  orientation,
  paper,
  starting,
  creditsBlocked,
  onStart,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sections: DesignSection[]
  /** The section whose custom design is applied. */
  sourceCode: string
  sourceTitle: string
  orientation: Orientation
  paper: CustomPaper
  starting: boolean
  /** True when the company can't afford the AI run right now. */
  creditsBlocked: boolean
  onStart: (sectionCodes: string[]) => void
}) {
  const candidates = useMemo(
    () => applyCandidates(sections, sourceCode, isReportGeneratedSection),
    [sections, sourceCode],
  )
  const [ticks, setTicks] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(candidates.map((c) => [c.code, c.ticked])),
  )
  const chosen = tickedCodes(candidates, ticks)
  const usable = candidates.filter((c) => !c.problem)
  const byCode = useMemo(
    () => Object.fromEntries(sections.map((s) => [s.section_code, s])),
    [sections],
  )

  const tickAll = (on: boolean) =>
    setTicks(Object.fromEntries(usable.map((c) => [c.code, on])))

  return (
    <Dialog open={open} onOpenChange={(next) => !starting && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[90vh] max-w-xl flex-col gap-0 p-0"
        // The popup itself takes focus, not "Select all": a ring on a link
        // nobody pointed at reads like a pre-made choice. Tab still starts there.
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader className="space-y-1.5 border-b px-6 pb-4 pt-6 text-start">
          <DialogTitle className="text-base">Apply this design to other sections</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed">
            Each section you tick gets a copy of the custom design from{" "}
            <span className="font-medium text-slate-800" dir="auto">“{sourceTitle}”</span>.
            AI then fits it to that section&apos;s own content (sizes, spacing,
            room for every figure) and checks that it looks finished and like this one. Only the{" "}
            {PAPER_WORDS[paper]} pages change.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-3 px-6 py-2.5 text-[12px]">
          <span className="text-slate-500">
            Financial sections start unticked: a prose design rarely suits their tables.
          </span>
          <span className="flex shrink-0 gap-3">
            <button
              type="button"
              className="font-medium text-indigo-700 underline-offset-2 hover:underline disabled:opacity-50"
              onClick={() => tickAll(true)}
              disabled={starting || usable.length === 0}
            >
              Select all
            </button>
            <button
              type="button"
              className="font-medium text-indigo-700 underline-offset-2 hover:underline disabled:opacity-50"
              onClick={() => tickAll(false)}
              disabled={starting || chosen.length === 0}
            >
              Select none
            </button>
          </span>
        </div>

        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 pb-3" aria-label="Sections">
          {candidates.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-slate-500">
              There are no other sections to apply it to.
            </li>
          )}
          {candidates.map((candidate) => {
            const id = `apply-to-${candidate.code}`
            const checked = !candidate.problem && Boolean(ticks[candidate.code])
            const disabled = Boolean(candidate.problem) || starting
            const section = byCode[candidate.code]
            return (
              <li key={candidate.code}>
                <label
                  htmlFor={id}
                  className={cn(
                    "flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                    checked ? "border-indigo-200 bg-indigo-50/60" : "border-slate-200 hover:bg-slate-50",
                    disabled ? "cursor-not-allowed" : "cursor-pointer",
                    candidate.problem && "opacity-60",
                  )}
                >
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                    checked={checked}
                    disabled={disabled}
                    onChange={(event) =>
                      setTicks((old) => ({ ...old, [candidate.code]: event.target.checked }))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-[13px] font-medium text-slate-900" dir="auto">
                        {candidate.title}
                      </span>
                      {candidate.financial && (
                        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-800">
                          Financial
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">
                      {candidate.problem ?? (section ? currentDesignText(section, orientation) : "")}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>

        <DialogFooter className="flex-col gap-2 border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
          <div className="min-w-0 text-start">
            <p className="text-[12px] text-slate-600" aria-live="polite">
              {chosen.length === 0
                ? "Tick at least one section."
                : `${chosen.length} section${chosen.length === 1 ? "" : "s"} · ${estimateText(chosen.length)} · uses AI credits`}
            </p>
            <AiCreditsReason step="annual.design.apply_to_all" className="mt-0.5" />
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" className="h-9" onClick={() => onOpenChange(false)} disabled={starting}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="brand"
              className="h-9"
              onClick={() => onStart(chosen)}
              disabled={starting || chosen.length === 0 || creditsBlocked}
            >
              {starting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
              {startLabel(starting, chosen.length)}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
