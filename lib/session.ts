// Department session rules that more than one page needs to agree on.
// Kept here (rather than re-derived per page) because the flow is non-linear:
// the workspace, outline, and draft pages must lock at exactly the same moment,
// or the user finds a door that opens from one side only.

import type { Session, SessionStatus } from "@/types"

// Statuses in which the department user may still change answers, outline
// titles, and the draft. Status-only by design: generating a draft is not a
// commitment, submitting is — so nothing here keys off draft existence.
// `assigned`/`hod_curation` are excluded: the questions aren't with the user yet.
// `not_started` is included because the backend flips status on first save.
const EDITABLE_STATUSES: readonly SessionStatus[] = [
  "not_started",
  "in_progress",
  "reopened",
]

/** True while the department user can still change anything in the session. */
export function canEditSession(status: SessionStatus | undefined): boolean {
  return !!status && EDITABLE_STATUSES.includes(status)
}

/** True once the report is with the PM (or approved) — terminal for the dept user. */
export function isSessionSubmitted(status: SessionStatus | undefined): boolean {
  return status === "submitted" || status === "approved"
}

/** True when every current question has an answer ("N/A" counts as one). */
export function allQuestionsAnswered(session: Pick<Session, "questions" | "answers">): boolean {
  const questions = session.questions ?? []
  const answers = session.answers ?? []
  if (questions.length === 0) return false
  return questions.every((question) =>
    answers.some((a) => a.question_id === question.question_id && !!a.answer?.trim()),
  )
}

// Structural, not `Session`, so PM/HOD session shapes can pass through without
// coupling to the full interface.
type DraftFields = Pick<
  Session,
  "draft_content" | "ai_generated_draft" | "final_submission"
>

/**
 * The working copy of the draft — what the editor should show.
 *
 * Order matters, and `??` (not `||`) matters: an empty string is a real value,
 * meaning "the user deliberately cleared this", and must not fall through.
 *
 *   draft_content    — live edits, and the AI output that seeded them
 *   final_submission — nulled draft_content means this was submitted; on reopen
 *                      this is the text the user actually sent, so it wins over
 *                      the stale raw AI output below
 *   ai_generated_draft — last resort / provenance
 */
export function draftContent(session: DraftFields | undefined): string {
  return (
    session?.draft_content ??
    session?.final_submission ??
    session?.ai_generated_draft ??
    ""
  )
}

/** True when a draft exists in any form — gates the "Draft" navigation affordance. */
export function hasDraft(session: DraftFields | undefined): boolean {
  return draftContent(session).trim().length > 0
}

// ── Forward action on the Headings page ─────────────────────────────────────
export type DraftAction = "generate" | "open" | "rebuild"

/** What the Headings page button does: write the first draft, open the
 *  existing one, or rewrite it because a heading was renamed. */
export function draftAction(draftExists: boolean, outlineEdited: boolean): DraftAction {
  if (!draftExists) return "generate"
  if (outlineEdited) return "rebuild"
  return "open"
}

// ── Staleness ───────────────────────────────────────────────────────────────
// The flow is non-linear, so "I edited my answers after this was built" is a
// normal thing to do rather than an error — but nothing downstream rebuilds
// itself, so the user has to be told. Both clocks must be present to compare:
// sessions predating these fields have neither and correctly show no warning.

type StaleFields = Pick<
  Session,
  "answers_updated_at" | "outline_generated_at" | "draft_generated_at"
>

function answersNewerThan(
  session: StaleFields | undefined,
  builtAt: string | null | undefined
): boolean {
  const answersAt = session?.answers_updated_at
  if (!answersAt || !builtAt) return false
  const a = Date.parse(answersAt)
  const b = Date.parse(builtAt)
  if (Number.isNaN(a) || Number.isNaN(b)) return false
  return a > b
}

/** True when answers changed after the outline was generated. */
export function isOutlineStale(session: StaleFields | undefined): boolean {
  return answersNewerThan(session, session?.outline_generated_at)
}

/** True when answers changed after the draft was generated. */
export function isDraftStale(session: StaleFields | undefined): boolean {
  return answersNewerThan(session, session?.draft_generated_at)
}

// ── First read of the client's files ────────────────────────────────────────
// Session steps before any answer extraction has run (empty = never opened).
const STEPS_BEFORE_EXTRACTION = ["", "questions_viewed", "documents_uploaded"]

/** True until answers have been read from documents once. The client's files are
 *  read automatically only while this is true. */
export function isBeforeExtraction(session: Pick<Session, "current_step">): boolean {
  return STEPS_BEFORE_EXTRACTION.includes(session.current_step ?? "")
}

// ── Failed answer extraction ────────────────────────────────────────────────
// Which files an extraction reads, and how the failure banner names them.
export type ExtractionTarget = { documentIds: string[]; fromClient: boolean; fileNames: string[] }

export const EXTRACTION_SYSTEM_ISSUE_MESSAGE =
  "We couldn't extract answers from your documents due to a system issue."

const failedExtractionKey = (sessionId: string) => `failed-extraction:${sessionId}`

/** Remember a failed extraction for this tab, so the Try again banner survives
 *  leaving the dashboard for the questions page, and a reload. */
export function rememberFailedExtraction(sessionId: string, target: ExtractionTarget): void {
  try {
    sessionStorage.setItem(failedExtractionKey(sessionId), JSON.stringify(target))
  } catch {
    /* storage blocked: the banner just doesn't survive a page change */
  }
}

/** The remembered failed extraction for this session, or null. */
export function readFailedExtraction(sessionId: string): ExtractionTarget | null {
  try {
    const raw = sessionStorage.getItem(failedExtractionKey(sessionId))
    return raw ? (JSON.parse(raw) as ExtractionTarget) : null
  } catch {
    return null
  }
}

/** Forget it once an extraction succeeds. */
export function forgetFailedExtraction(sessionId: string): void {
  try {
    sessionStorage.removeItem(failedExtractionKey(sessionId))
  } catch {
    /* ignore */
  }
}
