// Small rules that decide which button or message fits the current stage.
// Kept out of the pages so they can be tested without a browser.

import type { BuildReadiness } from "@/types"
import type { ShareResponsePayload } from "@/lib/api/share"
import type { DepartmentShareState } from "@/lib/api/hod"

/** Hours the server makes Spark wait between two resends of a client link. */
const RESEND_WAIT_HOURS = 48
const HOUR_MS = 60 * 60 * 1000

/** Hours left before the link can be resent, rounded up. 0 means now. */
export function resendWaitHours(lastResentAt: string | null | undefined, now: number): number {
  if (!lastResentAt) return 0
  const last = Date.parse(lastResentAt)
  if (Number.isNaN(last)) return 0
  const left = Math.ceil((last + RESEND_WAIT_HOURS * HOUR_MS - now) / HOUR_MS)
  return Math.min(Math.max(left, 0), RESEND_WAIT_HOURS)
}

const REMIND_STATUSES = ["not_started", "in_progress", "reopened"]

/** The departments that still owe their report, so "Remind All" writes to them. */
export function departmentsToRemind<T extends { status: string }>(departments: T[]): T[] {
  return departments.filter((d) => REMIND_STATUSES.includes(d.status))
}

/** The banner on the cycle page once every department is approved. */
export function allApprovedBanner(
  readiness: Pick<BuildReadiness, "report_assembled" | "report_approved"> | undefined,
): { title: string; text: string } {
  if (readiness?.report_assembled && readiness.report_approved) {
    return { title: "Your report is approved", text: "Open it to read or download it." }
  }
  if (readiness?.report_assembled) {
    return { title: "Your report is ready to review", text: "Every section is in one report. Open it to check it." }
  }
  return {
    title: "Every department is approved",
    text: "The report builder is open. Analyze the drafts to continue.",
  }
}

/** The link on a question card. A closed session can only be read. */
export function questionCardLabel(canEdit: boolean, done: boolean): string {
  if (!canEdit) return "View"
  return done ? "Edit" : "Answer"
}

/** The "Final Report" step on the cycle page, from the report's real state. */
export function finalReportState(
  readiness: Pick<BuildReadiness, "report_assembled" | "report_approved"> | undefined,
  generatedHere: boolean,
): "Approved" | "Generated" | "Pending" {
  if (readiness?.report_assembled && readiness.report_approved) return "Approved"
  if (readiness?.report_assembled || generatedHere) return "Generated"
  return "Pending"
}

/** True when the client has given answers that a new link would clear. */
export function hasClientAnswers(response: ShareResponsePayload | null | undefined): boolean {
  return Object.values(response ?? {}).some((value) =>
    Array.isArray(value) ? value.length > 0 : Boolean(value),
  )
}

/** Badge and button on a Lead's card once every question is reviewed. The
 *  client step can still stand between the review and assigning. */
export function reviewedCardStep(
  state: Pick<DepartmentShareState, "required" | "share"> | undefined,
): { badge: string; button: string } {
  if (!state) return { badge: "Reviewed", button: "Open" }
  if (!state.share) {
    return state.required
      ? { badge: "Ready for the client", button: "Send to client" }
      : { badge: "Ready to assign", button: "Assign" }
  }
  if (state.share.status === "approved") return { badge: "Ready to assign", button: "Assign" }
  if (state.share.status === "pending") return { badge: "Waiting for client", button: "View" }
  // The client answered. Only Spark can approve those answers.
  return state.required
    ? { badge: "Client answered", button: "Review client answers" }
    : { badge: "Spark is checking", button: "View" }
}
