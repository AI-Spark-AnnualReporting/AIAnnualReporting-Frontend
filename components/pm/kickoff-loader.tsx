"use client"

import { useEffect, useState } from "react"
import { AiLoadingOverlay } from "@/components/report/AiLoadingScreen"

/**
 * Full-screen loader while the kickoff generates every department's questions
 * — up to ~3 minutes, and not streamed, so the steps are paced on a timer.
 *
 * Only the wording lives here. The look is the app-wide AiLoadingOverlay, so
 * this wait reads the same as the report builder's and every other.
 */

const STAGES = [
  "Reading your strategic brief",
  "Identifying key themes & KPIs",
  "Mapping each department",
  "Drafting tailored questions",
  "Polishing the question set",
  "Final quality check",
]

const TIPS = [
  "A detailed strategic brief produces sharper, less generic questions.",
  "Every department gets its own tailored question set — never copy-pasted.",
  "You can review and edit every question once they're generated.",
  "Naming specific KPIs in your brief helps the AI ask measurable questions.",
  "Questions are written to draw out evidence, not just yes/no answers.",
]

/** Roughly how long generation takes, so the steps pace across the real wait
 *  rather than reaching the last one in seconds and sitting there. */
const ESTIMATED_MS = 150_000

const MEETINGS_STAGE = "Summarizing your meetings"

/**
 * @param meetings Spark only. "reading": transcripts are still being read, so
 *   the questions have not started. "read": they were, and now the questions
 *   run. Left out when there was nothing to wait for.
 */
export function KickoffLoader({ meetings }: { meetings?: "reading" | "read" }) {
  const [questionStage, setQuestionStage] = useState(0)
  const reading = meetings === "reading"

  // The meetings take as long as they take, so the question steps can only be
  // paced from the moment the questions start.
  useEffect(() => {
    if (meetings !== "read") return
    const timer = setInterval(
      () => setQuestionStage((stage) => Math.min(stage + 1, STAGES.length - 1)),
      ESTIMATED_MS / STAGES.length,
    )
    return () => clearInterval(timer)
  }, [meetings])

  let activeStage: number | undefined
  if (meetings) activeStage = reading ? 0 : questionStage + 1

  return (
    <AiLoadingOverlay
      title={reading ? MEETINGS_STAGE : "Generating your questions"}
      subtitle={
        reading
          ? "The questions start as soon as every transcript has been read."
          : "A tailored question set for every department, drawn from your strategic brief."
      }
      milestones={meetings ? [MEETINGS_STAGE, ...STAGES] : STAGES}
      activeMilestone={activeStage}
      tips={TIPS}
      estimatedMs={ESTIMATED_MS}
      showProgress={false}
    />
  )
}
