"use client"

import { cn } from "@/lib/utils"

/** How the department questions are written. Chosen at kickoff, Spark only. */
export type QuestionStyle = "short" | "long" | "mixed"

type StyleOption = {
  value: QuestionStyle
  label: string
  meaning: string
  bestFor: string
  /* The little sketch of the question's shape: dark = question line, grey = guidance line. */
  sketch: { guidance: boolean; width: string }[]
  exampleQuestion: string
  exampleGuidance: string
}

const OPTIONS: StyleOption[] = [
  {
    value: "short",
    label: "Short",
    meaning: "One line per question.",
    bestFor: "quick answers, busy departments.",
    sketch: [
      { guidance: false, width: "90%" },
      { guidance: false, width: "75%" },
      { guidance: false, width: "85%" },
    ],
    exampleQuestion: "How many people joined the company this year, and in which areas?",
    exampleGuidance: "",
  },
  {
    value: "long",
    label: "Long",
    meaning: "Each question plus 2–3 lines on what to include: figures, examples, comparisons.",
    bestFor: "detailed, evidenced answers.",
    sketch: [
      { guidance: false, width: "90%" },
      { guidance: true, width: "100%" },
      { guidance: true, width: "70%" },
    ],
    exampleQuestion: "How many people joined the company this year, and in which areas?",
    exampleGuidance:
      "Give the total number of new hires and the split by department. Compare with last year and mention any graduate or national hiring programmes.",
  },
  {
    value: "mixed",
    label: "Mixed",
    meaning: "The AI decides per question: detail where it is needed, one line where it is not.",
    bestFor: "a balance of the two.",
    sketch: [
      { guidance: false, width: "90%" },
      { guidance: true, width: "80%" },
      { guidance: false, width: "70%" },
    ],
    exampleQuestion: "What were your main sustainability results this year?",
    exampleGuidance:
      "Include energy and emissions figures against last year, and one project that made a difference.",
  },
]

/* Short / Long / Mixed picker for the kickoff windows (cycle page brief dialog
   and Approve & kickoff): three cards that say what each style means, plus an
   example question in the chosen style. Callers show it only to
   spark_internal on a Spark cycle (its Project Manager is a Spark user); the
   backend 403s anything but Short otherwise (plan: learned-question-instructions.md). */
export function QuestionStyleChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: QuestionStyle
  onChange: (value: QuestionStyle) => void
  disabled?: boolean
}) {
  const selected = OPTIONS.find((option) => option.value === value) ?? OPTIONS[0]

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <div>
        <legend className="text-sm font-semibold text-foreground">Question style</legend>
        <p className="text-xs text-muted-foreground">How detailed every department&apos;s questions are.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {OPTIONS.map((option) => {
          const isSelected = option.value === selected.value
          return (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer flex-col gap-2 rounded-xl border p-3.5 transition-colors",
                isSelected
                  ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600"
                  : "border-border bg-background hover:bg-muted/50",
                disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <span className="flex items-center justify-between">
                <span className="text-sm font-bold text-foreground">{option.label}</span>
                <input
                  type="radio"
                  name="question-style"
                  value={option.value}
                  checked={isSelected}
                  onChange={() => onChange(option.value)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </span>
              <span className="flex flex-col gap-1" aria-hidden="true">
                {option.sketch.map((line, index) => (
                  <span
                    key={index}
                    className={cn("h-1.5 rounded-full", line.guidance ? "bg-gray-300" : "bg-indigo-500")}
                    style={{ width: line.width }}
                  />
                ))}
              </span>
              <span className="text-xs leading-relaxed text-foreground/80">{option.meaning}</span>
              <span className="text-[11px] leading-relaxed text-muted-foreground">
                <span className="font-semibold">Best for:</span> {option.bestFor}
              </span>
            </label>
          )
        })}
      </div>

      <div className="rounded-lg border bg-muted/30 px-3.5 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Example question ({selected.label})
        </p>
        <p className="mt-1 text-sm font-medium text-foreground">{selected.exampleQuestion}</p>
        {selected.exampleGuidance && (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{selected.exampleGuidance}</p>
        )}
      </div>
    </fieldset>
  )
}
