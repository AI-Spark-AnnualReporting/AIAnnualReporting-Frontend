import apiClient from "./client"
import type { DepartmentClaim } from "./pm"
import type {
  KickoffHistoryEntry,
  ShareEmailStatus,
  SharePayload,
  ShareResponsePayload,
  ShareStatus,
} from "./share"

// ── HOD (Head of Department) curation API ──────────────────────────────────

export type ReviewStatus = "pending" | "approved" | "rejected"

export interface HODQuestion {
  question_id: string
  question: string
  order: number
  review_status?: ReviewStatus | null
  /** "hod" or "client" — who wrote it, when not the AI. */
  added_by?: string | null
  /** "client" when the client reworded it on their link. */
  edited_by?: string | null
  /** The Lead added it after Assign & send; shown as "New" to the person answering. */
  added_after_assign?: boolean | null
  /** "upload" when it came from the question upload; shown as "From document". */
  source?: string | null
}

export interface HODAnswer {
  question_id: string
  question?: string
  answer?: string
  ai_suggestion?: string | null
  extraction_status?: string | null
}

export interface HODSession {
  session_id: string
  cycle_id: string
  department_id: string
  status: string
  questions: HODQuestion[]
  rejected_questions?: HODQuestion[] | null
  answers?: HODAnswer[] | null
  progress_percentage?: number | null
  review_notes?: string | null
  submitted_at?: string | null
  reviewed_at?: string | null
  // The department's finalized report, surfaced so the HOD reviews the actual
  // draft — not only the raw Q&A. Resolve for display via draftContent() in
  // lib/session.ts (final_submission ?? draft_content ?? ai_generated_draft):
  // on a submitted session draft_content is nulled and final_submission holds
  // the text. Returned by GET /hod/sessions/{id} (mirrors GET /pm/sessions/{id}).
  final_submission?: string | null
  draft_content?: string | null
  ai_generated_draft?: string | null
  // The facts read out of this department's answers, written when the HOD
  // approves. Empty while the session is still under review — with extraction
  // happening at approval, there is nothing to show until then. Already on the
  // response: GET /hod/sessions/{id} selects the whole session row.
  department_claims?: DepartmentClaim[] | null
  department_claims_extracted_at?: string | null
  /** Insight cards, the PM's own text included (id "manual"). */
  additional_insights?: { items?: { id: string; summary: string }[] } | null
  hod_user_id?: string | null
  user_id?: string | null
  /** When the HOD sent the questions on (Assign & send); null while still in review. */
  routed_at?: string | null
  departments?: { department_name?: string; department_code?: string } | null
  reporting_cycles?: {
    cycle_name?: string
    fiscal_year?: number
    submission_deadline?: string
    status?: string
    content_language?: string
  } | null
  users?: { full_name?: string; email?: string } | null
}

// ── Question upload (Spark only) ───────────────────────────────────────────

/** One question found in an uploaded file. */
export interface UploadedQuestion {
  text: string
  /** Number (1-based) of an earlier question in the file it repeats. */
  duplicate_of?: number | null
  /** Id of the current question it matches. */
  matches_question_id?: string | null
}

/** The questions found in an uploaded file. Nothing is saved yet. */
export interface QuestionUploadParse {
  filename: string
  /** "ai" when the AI picked them out: the screen asks the user to check them. */
  method: "rules" | "ai"
  note?: string | null
  questions: UploadedQuestion[]
}

/** The choice from the review screen. */
export type QuestionUploadApplyBody =
  | { mode: "replace_all"; questions: string[] }
  | { mode: "swap"; swaps: { question_id: string; text: string }[]; added: string[] }

export interface AssignableUser {
  user_id: string
  full_name?: string | null
  title?: string | null
  email?: string | null
}

// ── The department's questions with the client (Spark-led sessions) ────────

/** One department share, as the HOD's page sees it. */
export interface DepartmentShare {
  id: string
  cycle_id: string
  session_id: string
  stage: "department_questions"
  status: ShareStatus
  url: string
  client_email: string
  email_status: ShareEmailStatus
  reminder_count: number
  last_reminded_at?: string | null
  review_comment?: string | null
  revision_count: number
  client_note?: string | null
  /** What the link shows: the questions, with the client's wording and their own. */
  payload: SharePayload
  /** What the client sent: answers, rejected ids, edits. */
  response: ShareResponsePayload
  created_at?: string | null
  responded_at?: string | null
  approved_at?: string | null
}

export interface DepartmentShareState {
  /** True when this user must go through the client before assigning (Spark). */
  required: boolean
  share: DepartmentShare | null
  /** The client email this department used last time. */
  suggested_email?: string | null
}

export const hodApi = {
  listSessions: async (status?: string): Promise<HODSession[]> => {
    const { data } = await apiClient.get("/hod/sessions", {
      params: status ? { status } : undefined,
    })
    return data.sessions ?? []
  },

  getSession: async (sessionId: string): Promise<HODSession> => {
    const { data } = await apiClient.get(`/hod/sessions/${sessionId}`)
    return data.session
  },

  reviewQuestion: async (
    sessionId: string,
    questionId: string,
    body: { review_status?: ReviewStatus; text?: string },
  ): Promise<HODSession> => {
    const { data } = await apiClient.put(`/hod/sessions/${sessionId}/questions/${questionId}`, body)
    return data.session
  },

  addQuestion: async (sessionId: string, text: string): Promise<HODSession> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/questions`, { text })
    return data.session
  },

  removeQuestion: async (sessionId: string, questionId: string): Promise<HODSession> => {
    const { data } = await apiClient.delete(`/hod/sessions/${sessionId}/questions/${questionId}`)
    return data.session
  },

  approveAll: async (sessionId: string): Promise<HODSession> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/questions/approve-all`)
    return data.session
  },

  // Reads the file and returns its questions; saves nothing. Spark only.
  parseQuestionUpload: async (sessionId: string, file: File): Promise<QuestionUploadParse> => {
    const formData = new FormData()
    formData.append("file", file)
    // Drop the default JSON Content-Type so axios sets the multipart boundary.
    // The AI may read the file, which can take a while.
    const { data } = await apiClient.post(
      `/hod/sessions/${sessionId}/question-upload/parse`,
      formData,
      { headers: { "Content-Type": undefined }, timeout: 120000 },
    )
    return data
  },

  // Saves the swaps or the replace-all choice. Spark only.
  applyQuestionUpload: async (sessionId: string, body: QuestionUploadApplyBody): Promise<HODSession> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/question-upload/apply`, body)
    return data.session
  },

  assignableUsers: async (sessionId: string): Promise<AssignableUser[]> => {
    const { data } = await apiClient.get(`/hod/sessions/${sessionId}/assignable-users`)
    return data.users ?? []
  },

  assign: async (
    sessionId: string,
    body: { user_id: string; note?: string },
  ): Promise<HODSession> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/assign`, body)
    return data.session
  },

  clientShare: async (sessionId: string): Promise<DepartmentShareState> => {
    const { data } = await apiClient.get(`/hod/sessions/${sessionId}/client-share`)
    return data
  },

  shareWithClient: async (sessionId: string, clientEmail: string): Promise<DepartmentShareState> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/client-share`, {
      client_email: clientEmail,
    })
    return data
  },

  approveClientShare: async (sessionId: string): Promise<DepartmentShareState> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/client-share/approve`)
    return data
  },

  sendBackClientShare: async (sessionId: string, comment: string): Promise<DepartmentShareState> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/client-share/send-back`, {
      comment,
    })
    return data
  },

  remindClient: async (sessionId: string): Promise<DepartmentShareState> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/client-share/remind`)
    return data
  },

  clientShareHistory: async (sessionId: string): Promise<KickoffHistoryEntry[]> => {
    const { data } = await apiClient.get(`/hod/sessions/${sessionId}/client-share/history`)
    return data.entries ?? []
  },

  reviewAnswers: async (
    sessionId: string,
    body: { action: "approved" | "reopened"; review_notes?: string },
  ): Promise<HODSession> => {
    const { data } = await apiClient.post(`/hod/sessions/${sessionId}/review`, body)
    return data.session
  },
}
