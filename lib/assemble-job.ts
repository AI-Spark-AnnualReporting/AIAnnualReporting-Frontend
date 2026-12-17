import { pmApi } from "@/lib/api/pm"
import type { FinalReport } from "@/types"

// Assembling runs in the background on the server: the click only STARTS it
// and gets a job id back. The job is saved on the server (running, then
// completed or failed), so the page asks about that job - never guessing from
// the report's save time, which other saves (an Undo, an Ignore) move too.
const POLL_INTERVAL_MS = 3_000
// A safety net only: the server itself reports a job that ran too long as
// failed. A normal run takes one to two minutes.
const POLL_GIVE_UP_MS = 10 * 60_000

/**
 * Wait for a background assemble job to finish.
 *
 * A failed check (a network blip, the dev server restarting) is just "not
 * yet": the run lives on the server, not in this request.
 *
 * @param jobId       From `pmApi.startAssemble`.
 * @param isCancelled Checked between polls; true stops waiting (the PM left).
 * @returns true once the job completed, false if cancelled.
 * @throws Error with the server's reason when the job failed, or when it
 *         never finished in time.
 */
export async function waitForAssembleJob(
  jobId: string,
  isCancelled: () => boolean = () => false,
): Promise<boolean> {
  const giveUpAt = Date.now() + POLL_GIVE_UP_MS
  while (Date.now() < giveUpAt) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
    if (isCancelled()) return false
    let job
    try {
      job = await pmApi.getAssembleJob(jobId)
    } catch {
      continue
    }
    if (job.status === "completed") return true
    if (job.status === "failed") {
      throw new Error(job.error || "Assembling failed. Please try again.")
    }
  }
  throw new Error("Assembling didn't finish. It may have hit an error. Please try again.")
}

// How long to look for the report when the start of an assemble got no answer.
// A normal run takes one to two minutes; this leaves room for a busy server.
const LATE_START_GIVE_UP_MS = 5 * 60_000

/**
 * Wait for a newly saved report after starting an assemble timed out.
 *
 * A start that times out has no job id to ask about, but the server may well
 * have started the run anyway (it answered late because it was busy). So this
 * looks at the report itself: a report that did not exist before, or whose
 * `generated_at` differs from the one seen before the click, is the new one.
 * Both times come from the server, so the browser's clock plays no part.
 *
 * @param cycleId             The cycle being assembled.
 * @param previousGeneratedAt The report's `generated_at` before the click, or
 *                            null when there was no report.
 * @param isCancelled         Checked between polls; true stops waiting.
 * @returns The new report, or null if none appeared in time (or cancelled).
 */
export async function waitForNewReport(
  cycleId: string,
  previousGeneratedAt: string | null,
  isCancelled: () => boolean = () => false,
): Promise<FinalReport | null> {
  const giveUpAt = Date.now() + LATE_START_GIVE_UP_MS
  while (Date.now() < giveUpAt) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
    if (isCancelled()) return null
    let report: FinalReport
    try {
      report = await pmApi.getFinalReport(cycleId)
    } catch {
      // No report yet (404) or a blip: keep looking.
      continue
    }
    if (report.generated_at !== previousGeneratedAt) return report
  }
  return null
}
