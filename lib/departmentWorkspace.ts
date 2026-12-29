// Rules for Spark's Departments pages (/pm/cycles/[id]/departments).
// Pure functions, so the list, the steps and the bottom bar agree.

import type { ReviewStatus } from "@/lib/api/hod"
import type { ShareStatus } from "@/lib/api/share"
import type { CycleSession, SessionStatus } from "@/types"

export type DepartmentFilter =
  | "all"
  | "not_started"
  | "in_progress"
  | "submitted"
  | "needs_changes"
  | "approved"

export type WorkspaceStep = "questions" | "answers" | "headings" | "draft" | "facts"

export const WORKSPACE_STEPS: readonly WorkspaceStep[] = ["questions", "answers", "headings", "draft", "facts"]

/** The filter pill a department belongs under. */
export function departmentFilter(status: SessionStatus): Exclude<DepartmentFilter, "all"> {
  if (status === "in_progress") return "in_progress"
  if (status === "submitted") return "submitted"
  if (status === "reopened") return "needs_changes"
  if (status === "approved") return "approved"
  return "not_started"
}

/** True when something is waiting for the PM's yes or no: a submitted draft, or
 *  the client's reply to the questions. */
export function waitsForReview(session: CycleSession): boolean {
  if (session.status === "submitted") return true
  return session.status === "hod_curation" && session.client_status === "responded"
}

/** How many of a department's questions still have no answer. */
export function missingCount(session: CycleSession): number {
  return Math.max(0, session.question_count - session.answered_count)
}

/** "1 answer missing" / "3 answers missing". */
export function missingText(missing: number): string {
  return `${missing} ${missing === 1 ? "answer" : "answers"} missing`
}

/** What is next while the questions are being checked and sent to the client. */
function questionsHint(session: CycleSession): string {
  if (session.client_status === "pending") return "Waiting on client"
  if (session.client_status === "responded") return "Client replied, check the answers"
  if (session.client_status === "approved") return "Ready to start answering"
  return session.pending_question_count > 0 ? "Questions to review" : "Questions ready to send"
}

/** Where a department's questions are on their way to the client. */
export type QuestionStage = "checking" | "no_client" | "to_send" | "sent" | "done"

/** The stage of the questions while they are being checked. `checking` is while
 *  the client step is still loading. */
export function questionStage(known: boolean, clientNeeded: boolean, share: ShareStatus | null): QuestionStage {
  if (!known) return "checking"
  if (share === "pending") return "sent"
  if (share) return "done"
  return clientNeeded ? "to_send" : "no_client"
}

/** The label on one question, or null for none. "Approved" alone looked like the
 *  client's approval, so once a client is involved it says what happened. */
export function questionLabel(review: ReviewStatus, stage: QuestionStage): string | null {
  if (review === "rejected") return "Rejected"
  if (review === "pending") return "Not approved yet"
  if (stage === "to_send") return "Approved to send"
  if (stage === "sent") return "Sent to client"
  if (stage === "no_client") return "Approved"
  // Loading, or the client's reply already shows under the question.
  return null
}

/** What the department needs next, or null when it is finished. */
export function departmentHint(session: CycleSession): string | null {
  if (session.status === "approved") return null
  if (session.status === "submitted") return "Ready for your review"
  if (session.question_count === 0) return "Questions not ready yet"
  if (session.status === "hod_curation") return questionsHint(session)
  const missing = missingCount(session)
  if (missing > 0) return missingText(missing)
  return "Ready to write the draft"
}

/** How many of the four steps (questions, answers, draft, facts) are done. */
export function doneSteps(session: CycleSession): number {
  if (session.status === "approved") return 4
  if (session.status === "submitted") return 3
  if (session.status === "assigned" || session.status === "hod_curation") return 0
  return missingCount(session) === 0 && session.question_count > 0 ? 2 : 1
}

/** Lower is more urgent: missing answers, then a review, then questions.
 *  8 and 9 mean there is nothing for the PM to do now. */
function urgency(session: CycleSession): number {
  if (session.status === "approved") return 9
  if (session.status === "submitted") return 1
  if (session.question_count === 0) return 8
  if (session.status === "hod_curation") {
    if (session.client_status === "pending") return 8
    return session.client_status === "responded" ? 1 : 2
  }
  return missingCount(session) > 0 ? 0 : 3
}

/** The department the bottom bar points to, or null when none needs
 *  the PM now: finished, or waiting on the client. */
export function nextDepartment(sessions: CycleSession[]): CycleSession | null {
  let next: CycleSession | null = null
  for (const session of sessions) {
    if (urgency(session) >= 8) continue
    if (!next || urgency(session) < urgency(next)) next = session
  }
  return next
}

/** The step a department opens on, from where its work is now. */
export function startingStep(status: string): WorkspaceStep {
  if (status === "approved") return "facts"
  if (status === "submitted") return "draft"
  if (status === "assigned" || status === "hod_curation") return "questions"
  return "answers"
}

/** The steps that get a tick on the timeline. A step counts only when its work
 *  is finished: Answers needs every question answered, even after the draft;
 *  Headings needs headings built from the latest answers (`headingsReady`), or
 *  a submitted / approved department, whose headings are locked and were used. */
export function finishedSteps(
  status: string, missing: number, questionCount: number, factsAreRead: boolean,
  headingsReady = false,
): WorkspaceStep[] {
  if (status === "assigned" || status === "hod_curation") return []
  const done: WorkspaceStep[] = ["questions"]
  if (questionCount > 0 && missing === 0) done.push("answers")
  const draftIsIn = status === "submitted" || status === "approved"
  if (headingsReady || draftIsIn) done.push("headings")
  if (draftIsIn) done.push("draft")
  if (status === "approved" && factsAreRead) done.push("facts")
  return done
}

/** The step named in the address, or null when it names none. */
export function readStep(value: string | null): WorkspaceStep | null {
  return WORKSPACE_STEPS.find((step) => step === value) ?? null
}

// ── Answers ─────────────────────────────────────────────────────────────────

/** Stored word for word, the same as the department's own page. */
export const NA_ANSWER = "N/A — This question does not apply to our department."

const NOT_FOUND_PREFIX = "information not found in uploaded documents"

/** True for a "Not applicable" answer. */
export function isNotApplicable(answer: string): boolean {
  return answer.startsWith("N/A")
}

/** True when reading the documents found nothing for this question. */
export function isNotFoundAnswer(answer: string | null | undefined): boolean {
  if (!answer) return false
  return answer.trim().toLowerCase().startsWith(NOT_FOUND_PREFIX)
}

/** The answer to show: the "not found" marker from extraction counts as empty. */
export function visibleAnswer(answer: string | null | undefined): string {
  if (!answer) return ""
  return answer.trim().toLowerCase().startsWith(NOT_FOUND_PREFIX) ? "" : answer
}

/** Index of the next question without an answer after `from`, wrapping round.
 *  Null when every question has one. */
export function nextMissingIndex(answers: string[], from: number): number | null {
  for (let step = 1; step <= answers.length; step += 1) {
    const index = (from + step) % answers.length
    if (!answers[index].trim()) return index
  }
  return null
}
