"use client"

/**
 * The strip under the Create Design header while "Apply to all" runs, and
 * after it ends (until the PM closes it).
 *
 * Running: what it is doing, a progress bar, and Stop. Finished or stopped:
 * how it went, the sections that need a look (each opens that section), and
 * Undo all. The sections themselves can be opened from the rail at any time:
 * a finished one already shows its new design.
 *
 * Plan: Centriton/.claude/plans/custom-template-apply-to-all.md
 */

import { CheckCircle2, CircleStop, Loader2, Undo2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { ApplyAllStatus } from "@/lib/api/createDesign"
import { finishedCount, finishedText, isRunning, runningText } from "@/lib/applyToAll"
import { cn } from "@/lib/utils"

/** How many "needs a look" names the strip lists before "and N more". */
const NAMES_SHOWN = 3

export function ApplyAllBanner({
  status,
  titles,
  onStop,
  stopping,
  onUndoAll,
  undoing,
  onClose,
  onOpenSection,
}: {
  status: ApplyAllStatus
  /** section code -> title, to name sections. */
  titles: Record<string, string>
  onStop: () => void
  stopping: boolean
  onUndoAll: () => void
  undoing: boolean
  onClose: () => void
  onOpenSection: (sectionCode: string) => void
}) {
  const running = isRunning(status)
  const total = status.total ?? 0
  const percent = total ? Math.round((finishedCount(status) / total) * 100) : 0
  const needLook = Object.entries(status.sections ?? {})
    .filter(([, s]) => s.state === "needs_look" && !s.undone)
    .map(([code]) => code)
  const anyChanged = Object.values(status.sections ?? {}).some(
    (s) => (s.state === "done" || s.state === "needs_look") && !s.undone,
  )

  return (
    <div
      role="status"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-2.5",
        running ? "border-indigo-200 bg-indigo-50" : status.status === "stopped"
          ? "border-slate-200 bg-slate-50" : "border-emerald-200 bg-emerald-50",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {running ? (
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" aria-hidden />
        ) : status.status === "stopped" ? (
          <CircleStop className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-slate-900">
            {running ? runningText(status) : finishedText(status)}
          </p>
          {running && (
            <div
              className="mt-1.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-indigo-100"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label="Sections finished"
            >
              <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${percent}%` }} />
            </div>
          )}
          {running && (
            <p className="mt-1 text-[11px] text-indigo-900/70">
              You can keep working. Finished sections show their new design in the list on the left.
            </p>
          )}
          {!running && status.message && (
            <p className="mt-0.5 text-[11px] text-slate-600">{status.message}</p>
          )}
          {needLook.length > 0 && (
            <p className="mt-1 text-[11px] text-amber-900">
              Needs a look:{" "}
              {needLook.slice(0, NAMES_SHOWN).map((code, i) => (
                <span key={code}>
                  {i > 0 && ", "}
                  <button
                    type="button"
                    onClick={() => onOpenSection(code)}
                    className="font-semibold underline underline-offset-2 hover:text-amber-950"
                    dir="auto"
                  >
                    {titles[code] ?? code}
                  </button>
                </span>
              ))}
              {needLook.length > NAMES_SHOWN && ` and ${needLook.length - NAMES_SHOWN} more`}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {running ? (
          <Button
            variant="outline"
            size="sm"
            className="h-8 bg-white"
            onClick={onStop}
            disabled={stopping || Boolean(status.stop_requested)}
          >
            {stopping || status.stop_requested
              ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              : <CircleStop className="mr-1.5 h-3.5 w-3.5" />}
            {status.stop_requested ? "Stopping…" : "Stop"}
          </Button>
        ) : (
          <>
            {anyChanged && (
              <Button variant="outline" size="sm" className="h-8 bg-white" onClick={onUndoAll} disabled={undoing}>
                {undoing
                  ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  : <Undo2 className="mr-1.5 h-3.5 w-3.5" />}
                Undo all
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onClose}
              aria-label="Close this message"
            >
              <X className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
