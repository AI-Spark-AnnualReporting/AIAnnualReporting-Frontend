"use client"

import Link from "next/link"
import { ArrowLeft, Check, Layers, Lock, Palette } from "lucide-react"
import { cn } from "@/lib/utils"

/* The Plan page's header and 2-step bar. Also used by the Batch 1 screen
   (batch delivery), which looks exactly like the Plan page. */

export type Step = 1 | 2

// ─────────────────────────── Header ───────────────────────────

export function PlanHeader({
  cycleId,
  cycleName,
  right,
  confirmLeave,
  eyebrow = "Review the plan before we build",
}: {
  cycleId: string
  cycleName: string | undefined
  right: React.ReactNode
  /** Unsaved source edits would be lost — ask before navigating away. */
  confirmLeave?: boolean
  /** The small label above the cycle name. */
  eyebrow?: string
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-4">
        <Link
          href={`/pm/cycles/${cycleId}`}
          onClick={(e) => {
            if (!confirmLeave) return
            // beforeunload does not fire on a client-side route change, so the
            // back arrow needs its own guard.
            if (
              !window.confirm(
                "Your source changes haven't been saved yet. Leave without saving?",
              )
            ) {
              e.preventDefault()
            }
          }}
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
          aria-label="Back to cycle"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            {eyebrow}
          </p>
          <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            {cycleName ?? "Untitled cycle"}
          </h1>
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

// ─────────────────────────── Step Indicator ───────────────────────────

interface StepLabel {
  label: string
  sublabel: string
}

const PLAN_STEPS: [StepLabel, StepLabel] = [
  { label: "Sections", sublabel: "Review & source" },
  { label: "Themes", sublabel: "Confirm the narrative" },
]

export function StepIndicator({
  step,
  canAdvance,
  onStep,
  labels = PLAN_STEPS,
}: {
  step: Step
  canAdvance: boolean
  onStep: (s: Step) => void
  /** The two steps' names. The Plan page's by default. */
  labels?: [StepLabel, StepLabel]
}) {
  const step1State: BubbleState = step === 1 ? "active" : "complete"
  const step2State: BubbleState =
    step === 2 ? "active" : canAdvance ? "available" : "locked"

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
      <ol className="flex items-center gap-3">
        <StepBubble
          n={1}
          icon={Layers}
          label={labels[0].label}
          sublabel={labels[0].sublabel}
          state={step1State}
          onClick={() => onStep(1)}
        />
        <StepConnector active={step === 2 || canAdvance} />
        <StepBubble
          n={2}
          icon={Palette}
          label={labels[1].label}
          sublabel={labels[1].sublabel}
          state={step2State}
          onClick={() => onStep(2)}
        />
      </ol>
    </div>
  )
}

type BubbleState = "active" | "complete" | "available" | "locked"

function StepBubble({
  n,
  icon: Icon,
  label,
  sublabel,
  state,
  onClick,
}: {
  n: number
  icon: React.ComponentType<{ className?: string }>
  label: string
  sublabel: string
  state: BubbleState
  onClick: () => void
}) {
  const isLocked = state === "locked"
  return (
    <li className="min-w-0 shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={isLocked}
        className={cn(
          "flex items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors",
          state === "active" && "bg-indigo-50",
          (state === "available" || state === "complete") && "hover:bg-slate-50",
          isLocked && "cursor-not-allowed opacity-60",
        )}
      >
        <span
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-all",
            state === "active" && "bg-indigo-600 text-white",
            state === "complete" && "bg-emerald-500 text-white",
            state === "available" && "bg-slate-100 text-slate-600",
            isLocked && "bg-slate-100 text-slate-400",
          )}
        >
          {state === "complete" ? (
            <Check className="h-4 w-4" strokeWidth={3} />
          ) : isLocked ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <span className="tabular-nums">{n}</span>
          )}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                state === "active" ? "text-indigo-600" : "text-slate-400",
              )}
            />
            <span
              className={cn(
                "truncate text-sm font-semibold",
                state === "active" ? "text-slate-900" : "text-slate-700",
              )}
            >
              {label}
            </span>
          </span>
          <span className="block truncate text-xs text-slate-400">
            {sublabel}
          </span>
        </span>
      </button>
    </li>
  )
}

function StepConnector({ active }: { active: boolean }) {
  return (
    <li
      aria-hidden
      className={cn(
        "h-px flex-1 transition-colors",
        active ? "bg-indigo-300" : "bg-slate-200",
      )}
    />
  )
}
