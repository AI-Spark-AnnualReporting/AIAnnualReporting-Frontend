import { CLIENT_UPLOAD_TIMEOUT_MS } from "@/lib/clientUpload"
import axios from "axios"
import { checkAiCreditsHeader } from "@/lib/aiCreditsToast"
import { apiClient } from "@/lib/api/client"
import type { AreaOfFocus } from "@/lib/areasOfFocus"
import type { ConceptMessage, GenerateBriefAnswer, SurveyQuestion } from "@/lib/api/pm"

/* ────────────────────────────────────────────────────────────────────────────
   Client sign-off on the kickoff wizard.

   Two callers live here and they must not share a transport:

   - Spark's own screens use `apiClient`, which attaches the Centriyon JWT and
     the acting-company header.
   - The client's page uses `publicClient` below. It has NO interceptors. The
     person holding the link has no account, no token and no company, and
     apiClient's 401 handler would bounce them to a Centriyon login they can
     never complete.
──────────────────────────────────────────────────────────────────────────── */

const BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "https://anualreport-hmc4gyfnc9e9emdf.canadacentral-01.azurewebsites.net/api/v1"

/** Deliberately bare: no auth header, no company header, no redirect-on-401. */
export const publicClient = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
})

// Out of AI credit: the backend says so on every response, failed ones included.
publicClient.interceptors.response.use(
  (response) => {
    checkAiCreditsHeader(response.headers)
    return response
  },
  (error) => {
    checkAiCreditsHeader(error.response?.headers)
    return Promise.reject(error)
  },
)

export type ShareStage = "questionnaire" | "brief" | "areas"
export type ShareStatus = "pending" | "responded" | "approved"
export type ShareEmailStatus = "pending" | "sent" | "failed"

/** One thing that happened to a gate — see the backend's history_service. */
export interface KickoffHistoryEntry {
  id: string
  /** Which gate it belongs to. */
  stage: ShareStage
  /** "generated" = the AI wrote it; "refined" = the AI changed it on an
   *  instruction, which is kept in `note`. */
  action:
    | "shared"
    | "client_sent"
    | "sent_back"
    | "approved"
    | "reminded"
    | "edited"
    | "generated"
    | "refined"
    /** Spark only: the departments were started before the client signed off. */
    | "continued_without_client"
    /** Spark only: Spark did the questionnaire or the brief itself. */
    | "approved_without_client"
    /** Department questions: the HOD assigned them; `note` is who to. */
    | "assigned"
  actor_type: "spark" | "client"
  actor_id?: string | null
  /** A Spark user's name, or the client's email. */
  actor_label?: string | null
  /** The gate's content before and after, shaped per stage. */
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  /** Send-back comment, the client's note, or the address it was shared with. */
  note?: string | null
  at: string
  /** Moves when Spark's autosaves are folded into one edit. */
  updated_at: string
}

/** What the client sent back. Shape follows the stage. */
export interface ShareResponsePayload {
  answers?: GenerateBriefAnswer[]
  /** Questions the client wrote themselves. The server renumbers the ids and
   *  re-points their answers, so these are only ever a suggestion of an id. */
  added_questions?: { id: string; text: string; options?: string[] | null }[]
  /** Questions of ours the client reworded. Only ids their link showed them
   *  are applied; the new wording replaces the old one. */
  edited_questions?: { id: string; text: string; options: string[] | null }[]
  /** Questions the client rejected, recorded on the server as theirs. */
  rejected_question_ids?: string[]
  strategic_brief?: string
  areas_of_focus?: AreaOfFocus[]
  concept_messages?: ConceptMessage[]
}

/** One file a client attached on a department link. Download it with
 *  documentsApi.getDownloadUrl(id) (signed-in users only). */
export interface ClientSupportingDocument {
  id: string
  filename: string
  /** Only on the upload reply (not after a reload): the file's language —
   *  arabic / english / ambiguous (both) / unknown — and the cycle's. */
  detected_language?: string | null
  cycle_language?: "english" | "arabic" | null
}

/** The most supporting documents a client can attach on a department link.
 *  The server checks the same limit. */
export const MAX_CLIENT_DOCUMENTS = 10

/** What the client is being asked about. Shape follows the stage. */
export interface SharePayload {
  questions?: SurveyQuestion[]
  /** Department links only: the supporting documents the client attached. */
  documents?: ClientSupportingDocument[]
  strategic_brief?: string
  areas_of_focus?: AreaOfFocus[]
  concept_messages?: ConceptMessage[]
}

export interface ShareRequest {
  id: string
  cycle_id: string
  stage: ShareStage
  status: ShareStatus
  url: string
  client_email: string
  /** SMTP acceptance, not delivery — a bounce afterwards is invisible to us. */
  email_status: ShareEmailStatus
  reminder_count: number
  last_reminded_at?: string | null
  /** The latest note sent back to the client, and how many rounds so far. */
  review_comment?: string | null
  revision_count: number
  /** Their own note back to Spark. Brief and areas gates. */
  client_note?: string | null
  response: ShareResponsePayload
  /** The file the client attached, on the questionnaire gate only. Carried
   *  because it feeds the AI — the brief generator summarises its text — so
   *  approving the client's answers approves its influence on the brief. */
  document_name?: string | null
  document_id?: string | null
  created_at?: string | null
  viewed_at?: string | null
  responded_at?: string | null
  approved_at?: string | null
  approved_by?: string | null
  /** Spark only. Areas gate: set when Spark kicked off without waiting for the
   *  client (the report plan stays blocked until this share is approved).
   *  Questionnaire / brief gate: set when Spark did that step itself instead
   *  of sharing it — see wentAheadWithoutClient. */
  continued_without_client_at?: string | null
  continued_without_client_by?: string | null
}

/** True while an early kickoff is still waiting on the client's sign-off.
 *  Mirrors share_service.kicked_off_without_client on the backend. */
export const kickedOffWithoutClient = (share?: ShareRequest | null): boolean =>
  !!share?.continued_without_client_at && share.status !== "approved"

export interface CycleShares {
  cycle_id: string
  questionnaire?: ShareRequest | null
  brief?: ShareRequest | null
  areas?: ShareRequest | null
}

export interface ShareActionResult {
  share: ShareRequest
  message: string
}

/** The client's view. Carries no cycle id, company or user — only this one share. */
export interface ClientShareView {
  /** A kickoff gate, or one department's questions sent by its HOD. */
  stage: ShareStage | "department_questions"
  status: ShareStatus
  cycle_name: string
  /** Department links only: whose questions these are, e.g. "HR". */
  department_name?: string | null
  payload: SharePayload
  response: ShareResponsePayload
  submitted_at?: string | null
  /** Set when their work came back for changes — shown at the top of the page. */
  review_comment?: string | null
  revision_count: number
  /** The note they sent with their response, shown back to them read-only. */
  client_note?: string | null
  /** Who sent the link — shown as "Questions? <name> · <email>". */
  contact_name?: string | null
  contact_email?: string | null
  /** The file the client attached, if any. */
  document_name?: string | null
  /** Kickoff links: the steps this client was really sent, up to this one.
   *  Steps Spark did itself are left out. Missing on older servers. */
  client_steps?: ShareStage[]
}

export const shareApi = {
  /** Every gate's state. Readable by any PM, so a blocked screen can explain itself. */
  list: async (cycleId: string): Promise<CycleShares> => {
    const { data } = await apiClient.get<CycleShares>(`/pm/cycles/${cycleId}/shares`)
    return data
  },

  /** spark_internal only. Re-sharing rotates the token and kills the old link. */
  create: async (
    cycleId: string,
    body: { stage: ShareStage; client_email: string },
  ): Promise<ShareActionResult> => {
    const { data } = await apiClient.post<ShareActionResult>(
      `/pm/cycles/${cycleId}/share`,
      body,
    )
    return data
  },

  /** spark_internal only. This is what unblocks the wizard.
   *
   *  Approving the BRIEF also builds the areas of focus and concept messages
   *  from it, server-side — two LLM calls, so this one can take about a
   *  minute. Callers must show a loader rather than assume a status flip. */
  approve: async (cycleId: string, stage: ShareStage): Promise<ShareActionResult> => {
    const { data } = await apiClient.post<ShareActionResult>(
      `/pm/cycles/${cycleId}/share/${stage}/approve`,
      undefined,
      // The client default of 30s would abort mid-generation on the brief
      // gate, and the approval itself has already been written by then — the
      // PM would see a failure for something that actually succeeded.
      { timeout: 180000 },
    )
    return data
  },

  /** spark_internal only. Spark does the questionnaire or the brief itself
   *  instead of the client — only for a gate never shared, and it can't be
   *  shared afterwards. Skipping the BRIEF approves it, which writes the
   *  areas of focus and concept messages (about a minute, like approve). */
  skipClient: async (cycleId: string, stage: ShareStage): Promise<ShareActionResult> => {
    const { data } = await apiClient.post<ShareActionResult>(
      `/pm/cycles/${cycleId}/share/${stage}/skip-client`,
      undefined,
      { timeout: 180000 },
    )
    return data
  },

  /** spark_internal only. Rebuilds the areas of focus and concept messages
   *  from the signed-off brief.
   *
   *  Approving the brief normally does this. This is the retry for when that
   *  generation failed: the approval cannot be repeated, so without it the PM
   *  is stuck on an empty card. */
  /** One gate's history, newest first. spark_internal only. */
  history: async (cycleId: string, stage: ShareStage): Promise<KickoffHistoryEntry[]> => {
    const { data } = await apiClient.get<{ entries: KickoffHistoryEntry[] }>(
      `/pm/cycles/${cycleId}/history`,
      { params: { stage } },
    )
    return data.entries
  },

  generateAreas: async (cycleId: string) => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/areas-of-focus/generate`,
      undefined,
      { timeout: 180000 },
    )
    return data
  },

  /** spark_internal only. Reopens the same link with their answers still on
   *  it, plus a note saying what to change. */
  sendBack: async (
    cycleId: string,
    stage: ShareStage,
    comment: string,
  ): Promise<ShareActionResult> => {
    const { data } = await apiClient.post<ShareActionResult>(
      `/pm/cycles/${cycleId}/share/${stage}/send-back`,
      { comment },
    )
    return data
  },

  /** spark_internal only. Emails a reminder; unblocks nothing. */
  escalate: async (cycleId: string, stage: ShareStage): Promise<ShareActionResult> => {
    const { data } = await apiClient.post<ShareActionResult>(
      `/pm/cycles/${cycleId}/share/${stage}/escalate`,
    )
    return data
  },
}

/** The client's calls. No auth anywhere. */
export const clientShareApi = {
  view: async (token: string): Promise<ClientShareView> => {
    const { data } = await publicClient.get<ClientShareView>(
      `/share/${encodeURIComponent(token)}`,
    )
    return data
  },

  /** The client attaching their own strategic brief. Replace semantics: a
   *  second upload removes the first. No auth — the token is the credential. */
  uploadDocument: async (token: string, file: File): Promise<{ filename: string }> => {
    const form = new FormData()
    form.append("file", file)
    const { data } = await publicClient.post<{ filename: string }>(
      `/share/${encodeURIComponent(token)}/document`,
      form,
      // Let the browser set the multipart boundary; the instance default of
      // application/json would make the server reject the body. A longer wait
      // than the 30 s default: sending up to 20 MB on a slow line takes time.
      { headers: { "Content-Type": undefined }, timeout: CLIENT_UPLOAD_TIMEOUT_MS },
    )
    return data
  },

  /** Department links: add one supporting document (up to 10). */
  addSupportingDocument: async (token: string, file: File): Promise<ClientSupportingDocument> => {
    const form = new FormData()
    form.append("file", file)
    const { data } = await publicClient.post<ClientSupportingDocument>(
      `/share/${encodeURIComponent(token)}/document`,
      form,
      { headers: { "Content-Type": undefined }, timeout: CLIENT_UPLOAD_TIMEOUT_MS },
    )
    return data
  },

  /** Department links: remove one of the client's own supporting documents. */
  removeSupportingDocument: async (token: string, documentId: string): Promise<void> => {
    await publicClient.delete(
      `/share/${encodeURIComponent(token)}/documents/${encodeURIComponent(documentId)}`,
    )
  },

  submit: async (
    token: string,
    body: { response: ShareResponsePayload; client_note?: string },
  ): Promise<ClientShareView> => {
    const { data } = await publicClient.post<ClientShareView>(
      `/share/${encodeURIComponent(token)}/submit`,
      body,
    )
    return data
  },
}
