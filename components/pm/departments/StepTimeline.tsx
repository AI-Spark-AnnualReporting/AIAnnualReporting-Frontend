"use client"

import { Check } from "lucide-react"
import { WORKSPACE_STEPS, type WorkspaceStep } from "@/lib/departmentWorkspace"
import { cn } from "@/lib/utils"

const LABELS: Record<WorkspaceStep, string> = {
  questions: "Questions",
  answers: "Answers",
  headings: "Headings",
  draft: "Draft",
  facts: "Facts",
}

interface StepTimelineProps {
  current: WorkspaceStep
  /** The steps that are really finished, not only passed. */
  done: WorkspaceStep[]
  /** Steps that can't be opened yet. */
  locked: WorkspaceStep[]
  /** A small line under a step's name, such as "10/12". */
  counts: Partial<Record<WorkspaceStep, string>>
  onSelect: (step: WorkspaceStep) => void
}

/** The four steps of a department, drawn like Centriyon's Quarterly Report
 *  timeline (QuarterlyReportStepper). Any step that is not locked can be opened. */
export function StepTimeline({ current, done, locked, counts, onSelect }: StepTimelineProps) {
  const lastIndex = WORKSPACE_STEPS.length - 1
  return (
    <nav aria-label="Steps" className="flex items-start">
      {WORKSPACE_STEPS.map((step, index) => (
        <div key={step} className={cn("flex items-start", index < lastIndex && "flex-1")}>
          <TimelineStep
            label={LABELS[step]}
            number={index + 1}
            count={counts[step]}
            isCurrent={step === current}
            isDone={done.includes(step)}
            isLocked={locked.includes(step)}
            onClick={() => onSelect(step)}
          />
          {index < lastIndex && (
            <div
              className={cn(
                "mx-1.5 mt-[11px] h-[1.5px] flex-1 rounded-full transition-colors",
                done.includes(step) ? "bg-[#10B981]" : "bg-[#d5d8e5]",
              )}
            />
          )}
        </div>
      ))}
    </nav>
  )
}

/** One circle with its name and count. */
function TimelineStep({
  label, number, count, isCurrent, isDone, isLocked, onClick,
}: {
  label: string
  number: number
  count?: string
  isCurrent: boolean
  isDone: boolean
  isLocked: boolean
  onClick: () => void
}) {
  let circle = "border-[#d5d8e5] bg-white text-[#6b7189]"
  let name = "font-medium text-[#6b7189]"
  if (isDone) {
    circle = "border-[#10B981] bg-[#D1FAE5] text-[#10B981]"
    name = "font-medium text-[#3D8B75]"
  }
  if (isCurrent) {
    circle = "border-[#4040C8] bg-[#4040C8] text-white"
    name = "font-bold text-[#1F2340]"
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isLocked}
      aria-current={isCurrent ? "step" : undefined}
      title={isLocked ? "Finish the questions first" : undefined}
      className="flex min-w-16 flex-col items-center gap-1 rounded-lg disabled:cursor-not-allowed disabled:opacity-45"
    >
      <span className={cn("flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] text-[11px] font-semibold transition-colors", circle)}>
        {isDone ? <Check className="h-3 w-3" strokeWidth={3} aria-label="Done" /> : number}
      </span>
      <span className={cn("whitespace-nowrap text-[11px] leading-tight", name)}>
        {label}
        {count && <span className="ms-1 font-normal text-[#6b7189]">{count}</span>}
      </span>
    </button>
  )
}
