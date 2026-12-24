"use client"

import { useEffect, useState } from "react"
import { ListTree, Loader2 } from "lucide-react"
import { AiLoadingOverlay } from "@/components/report/AiLoadingScreen"
import { ClaimLine } from "@/components/report/ClaimLine"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { useRefreshDepartment } from "@/hooks/useDepartmentWorkspace"
import { useRetryClaimExtraction } from "@/hooks/useNotifications"
import type { HODSession } from "@/lib/api/hod"

// The facts are read in the background after approval, usually within half a
// minute. Same waiting times as the lead's review page.
const CHECK_EVERY_MS = 4_000
const STOP_AFTER_MS = 3 * 60_000
// About how long reading the facts usually takes, for the loader's steps.
const ESTIMATED_MS = 30_000

const LOADER_STEPS = [
  "Reading the approved answers",
  "Finding the facts and figures",
  "Linking each fact to its answer",
  "Checking the facts",
]

/**
 * True when the facts were read after the latest approval. On a re-approval
 * the server keeps the old "read at" time until the new facts are written, so
 * a time before the approval means the new facts are still being read.
 */
export function factsReadSinceApproval(session: HODSession): boolean {
  const readAt = session.department_claims_extracted_at
  if (!readAt) return false
  if (!session.reviewed_at) return true
  return new Date(readAt).getTime() >= new Date(session.reviewed_at).getTime()
}

/** Step 4. The facts read from the answers once the department is approved. */
export function FactsStep({ session, onRefetch }: { session: HODSession; onRefetch: () => void }) {
  const isRead = factsReadSinceApproval(session)
  // Facts from before the latest approval are old: wait for the new ones.
  const facts = isRead ? session.department_claims ?? [] : []
  const isWaiting = session.status === "approved" && !isRead
  const [stopped, setStopped] = useState(false)
  // The full-screen loader shows while the facts are read, then briefly says
  // it is done (onDone hides it). Opening a department whose facts are
  // already read shows no loader.
  const [showLoader, setShowLoader] = useState(isWaiting)
  const retry = useRetryClaimExtraction()
  const refresh = useRefreshDepartment(session.session_id)

  useEffect(() => {
    if (!isWaiting) return
    const check = setInterval(onRefetch, CHECK_EVERY_MS)
    const stop = setTimeout(() => {
      clearInterval(check)
      setStopped(true)
    }, STOP_AFTER_MS)
    return () => {
      clearInterval(check)
      clearTimeout(stop)
    }
  }, [isWaiting, onRefetch])

  if (showLoader && !stopped) {
    return <FactsLoader done={isRead} factCount={facts.length} onDone={() => setShowLoader(false)} />
  }

  if (facts.length > 0) {
    return (
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        {facts.map((claim) => <ClaimLine key={claim.id} claim={claim} />)}
      </div>
    )
  }

  let message = "The facts are read from the answers once you approve this department."
  if (isRead) message = "No facts found in these answers."
  else if (isWaiting && stopped) message = "Reading the facts is taking longer than usual."
  else if (isWaiting) message = "Reading the facts from the answers. This takes up to half a minute."

  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-center">
      {isWaiting && !stopped ? (
        <Loader2 className="h-6 w-6 animate-spin text-[#4040c8]" />
      ) : (
        <ListTree className="h-6 w-6 text-slate-300" />
      )}
      <p className="text-sm text-slate-500">{message}</p>
      {isWaiting && stopped && (
        <WorkspaceButton
          disabled={retry.isPending}
          onClick={() => retry.mutate(session.session_id, { onSuccess: () => void refresh() })}
        >
          {retry.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Read them again
        </WorkspaceButton>
      )}
    </div>
  )
}

/** The app's AI loading screen, worded for reading the facts. Same look as the
 *  "Extracting your answers" loader on the Answers step. */
function FactsLoader({
  done, factCount, onDone,
}: {
  done: boolean
  factCount: number
  onDone: () => void
}) {
  const doneTitle = factCount > 0 ? "Your facts are ready" : "No facts found in these answers"
  const doneSubtitle = factCount > 0
    ? `Found ${factCount} fact${factCount === 1 ? "" : "s"} in the approved answers.`
    : "The approved answers have no facts or figures to list."
  return (
    <AiLoadingOverlay
      title="Extracting facts"
      subtitle="Reading the approved answers for facts and figures."
      milestones={LOADER_STEPS}
      estimatedMs={ESTIMATED_MS}
      showProgress={false}
      done={done}
      doneTitle={doneTitle}
      doneSubtitle={doneSubtitle}
      onDone={onDone}
    />
  )
}
