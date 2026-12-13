"use client"

import { AlertTriangle, CalendarClock, CheckCircle2, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { cn, formatDate } from "@/lib/utils"

/* ── Approve & use — questions-deadline modal ────────────────────────────────
   Blocks the cycle from moving forward until the PM commits a date by which
   departments must answer their assigned questions. Past dates, and dates on
   or after the cycle's submission deadline, are rejected (the input's min/max,
   the `problem` message and a guarded confirm button), so there is no way to
   advance without a valid deadline. The decision itself is
   lib/questionsDeadline.ts; the parent passes its result in.

   Lived inside the brief review page until concept messages became the last
   step of the wizard; it's shared rather than duplicated. */
export function ApproveDeadlineDialog({
  open,
  onOpenChange,
  value,
  onChange,
  min,
  max,
  problem,
  hint,
  valid,
  canApprove,
  numQuestions,
  onNumQuestionsChange,
  submitting,
  onConfirm,
  cycleLabel,
  changedSinceResponse = false,
  withoutClient = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onChange: (value: string) => void
  min: string
  /** The day before the cycle's submission deadline; undefined = no limit. */
  max?: string
  /** What is wrong with `value` (questionsDeadlineProblem), or null. */
  problem: string | null
  /** The limit in words, shown while nothing is wrong (questionsDeadlineHint). */
  hint?: string | null
  valid: boolean
  canApprove: boolean
  numQuestions: number
  onNumQuestionsChange: (value: number) => void
  submitting: boolean
  onConfirm: () => void
  cycleLabel: string
  /** Spark edited the brief, areas or messages after the client sent them
   *  back. Kickoff is the point of no return, so it is said again here. */
  changedSinceResponse?: boolean
  /** spark_internal only: kicking off before the client signs off the areas. */
  withoutClient?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md gap-0 overflow-hidden p-0" hideClose={submitting}>
        {/* Themed header band */}
        <DialogHeader className="space-y-3 border-b bg-indigo-50 px-6 py-5 text-left">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <DialogTitle className="text-indigo-900">Set the questions deadline</DialogTitle>
            <p className="text-sm text-indigo-700/80">
              Approving locks in the brief for <span className="font-medium">{cycleLabel}</span>.
              Choose the date every department must answer its assigned questions by — they&apos;ll
              be notified straight away.
            </p>
          </div>
        </DialogHeader>

        {changedSinceResponse && (
          <div className="mx-6 mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
            <p className="flex items-start gap-1.5 text-sm font-semibold text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              You&apos;ve changed this since they sent it
            </p>
            <p className="mt-1.5 ps-6 text-xs text-amber-800">
              Kickoff writes every department&apos;s questions from this version, and
              the client&apos;s link still shows theirs.
            </p>
          </div>
        )}

        {withoutClient && (
          <div className="mx-6 mt-5 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <p className="text-sm font-semibold text-indigo-900">
              Starting before your client signs off
            </p>
            <p className="mt-1.5 text-xs text-indigo-800">
              Questions follow the report outline first, with every area of focus
              treated equally. The report itself can&apos;t be built until your
              client signs off the areas of focus.
            </p>
          </div>
        )}

        <div className="space-y-2 px-6 py-5">
          <label htmlFor="questions-deadline" className="text-sm font-medium text-foreground">
            Questions deadline
          </label>
          <Input
            id="questions-deadline"
            type="date"
            value={value}
            min={min}
            max={max}
            disabled={submitting}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={!!problem}
            aria-describedby="questions-deadline-help"
            className={cn(
              "h-11",
              problem && "border-destructive focus-visible:ring-destructive",
            )}
          />
          <div id="questions-deadline-help" className="space-y-1">
            {problem ? (
              <p className="text-xs font-medium text-destructive">{problem}</p>
            ) : valid ? (
              <p className="text-xs text-muted-foreground">
                Departments must answer by{" "}
                <span className="font-medium text-foreground">{formatDate(value)}</span>.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                A deadline is required before the cycle can move forward.
              </p>
            )}
            {!problem && hint && (
              <p className="text-xs text-muted-foreground">{hint}</p>
            )}
          </div>
        </div>

        {/* Questions-per-department slider (5-20, backend default 12) */}
        <div className="space-y-2 border-t px-6 py-5">
          <div className="flex items-center justify-between">
            <label htmlFor="num-questions" className="text-sm font-medium text-foreground">
              Questions per department:{" "}
              <span className="tabular-nums text-foreground">{numQuestions}</span>
            </label>
            {numQuestions === 12 && (
              <span className="text-xs text-muted-foreground">(default)</span>
            )}
          </div>
          <input
            id="num-questions"
            type="range"
            min={5}
            max={20}
            step={1}
            value={numQuestions}
            disabled={submitting}
            onChange={(e) => onNumQuestionsChange(parseInt(e.target.value, 10))}
            className="h-1.5 w-full cursor-pointer accent-indigo-600"
          />
          <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
            <span>5</span>
            <span>12</span>
            <span>20</span>
          </div>
          <p className="text-xs text-muted-foreground">
            How many questions the AI generates for each department.
          </p>
        </div>

        <DialogFooter className="gap-2 border-t bg-muted/30 px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={!canApprove || submitting}
            className="bg-indigo-600 text-white hover:bg-indigo-700"
          >
            {submitting ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Setting deadline…</>
            ) : (
              <><CheckCircle2 className="h-4 w-4" /> Approve &amp; continue</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
