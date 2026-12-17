import { apiClient } from "@/lib/api/client"
import { publicClient } from "@/lib/api/share"
import type { AssembledReport } from "@/lib/api/annual-design"
import type { ContentLanguage, FinalReport } from "@/types"

/* ────────────────────────────────────────────────────────────────────────────
   Client review of the assembled annual report.

   Spark sends the report to one client by private link. The client comments,
   then approves (the report locks) or asks for changes. Re-assembling after
   their answer makes the next version (v2, v3…); the last 3 are kept.

   The Arabic translation has its own link and versions: every internal call
   takes `arabic` and sends `?report=arabic`.

   Same two transports as the kickoff share (lib/api/share.ts): `apiClient` for
   Spark's and the PM's screens, the bare `publicClient` for the client's page.
──────────────────────────────────────────────────────────────────────────── */

export type ReportVersionStatus = "draft" | "shared" | "changes_requested" | "approved"
export type ReportShareStatus =
  | "pending"
  | "approved"
  | "changes_requested"
  | "revoked"

export interface ClientComment {
  id: string
  body: string
  /** The section it's about, and its title as the client saw it; null for the whole report. */
  section_code?: string | null
  section_title?: string | null
  is_draft: boolean
  created_at?: string | null
}

/** The client link's state. The link itself is only returned right after sharing. */
export interface ReportShare {
  status: ReportShareStatus
  client_email: string
  email_status?: "pending" | "sent" | "failed" | null
  shared_by?: string | null
  viewed_at?: string | null
  responded_at?: string | null
  reminder_count: number
  last_reminded_at?: string | null
  created_at?: string | null
  /** The live link, for spark_internal only, while the client holds it. */
  url?: string | null
}

export interface VersionSummary {
  version_no: number
  status: ReportVersionStatus
  assembled_at?: string | null
  shared_to_email?: string | null
  shared_at?: string | null
  viewed_at?: string | null
  decided_at?: string | null
  decision_note?: string | null
  comments: ClientComment[]
  word_count: number
  /** False for v1, or when the version before it is no longer kept. */
  has_previous: boolean
  /** Words added / removed since the version before it; null without one. */
  added_words: number | null
  deleted_words: number | null
}

/** One batch sent to the client, as a batch History row. Its word counts are
 *  against the batch sent before it. */
export interface BatchVersionSummary extends VersionSummary {
  batch_no: number
}

/** The Final Report History's link from the last batch sent to report v1:
 *  the words changed between them. */
export interface BatchReportLink {
  batch_no: number
  version_no: number
  added_words: number
  deleted_words: number
}

/** The batch History: the batches sent (newest first) and the link to report v1. */
export interface BatchHistory {
  batches: BatchVersionSummary[]
  /** Null when no batch was sent, or report v1 is no longer kept. */
  report_link: BatchReportLink | null
}

export interface ReportReviewState {
  /** e.g. "v2 · Changes requested". Null before the first version exists. */
  label: string | null
  status: ReportVersionStatus | null
  awaiting_client: boolean
  can_reassemble: boolean
  comment_count: number
  /** Newest first. */
  versions: VersionSummary[]
  share: ReportShare | null
  /** English, before the first share: why validation still blocks sharing. Null otherwise. */
  validation_blocker?: string | null
  /** English only: the cycle is built in batches, so the History also lists the batches. */
  built_in_batches?: boolean
}

export interface ShareWithClientResult {
  share: ReportShare
  /** Shown once so Spark can copy it; it is never returned again. */
  url: string
  message: string
}

/** A run of words in a changed paragraph. */
/**
 * One changed paragraph. A heading, bullet or text has `parts`; a table row
 * has `cells` (parts per cell) and its table's top row in `header` (null
 * when the row is the top row itself).
 */
export interface DiffParagraph {
  type: "heading" | "bullet" | "text" | "row"
  parts: DiffPart[]
  cells: DiffPart[][]
  header: string[] | null
  /** A row's table name: the subheading or "…:" line above the table; null when there is none. */
  table_title?: string | null
  /** The subheading this paragraph sits under; null before the first one. */
  subsection?: string | null
  /** An unchanged paragraph shown next to a change, so the reader sees where it sits. */
  context?: boolean
  /** How many unchanged paragraphs were left out just before this one. */
  skipped_before?: number
}

export interface DiffPart {
  kind: "added" | "deleted" | "same"
  text: string
}

export interface SectionDiff {
  code: string
  title: string
  status: "changed" | "same" | "added" | "removed"
  added: number
  deleted: number
  /** The changed paragraphs, each with its changed words marked, and the unchanged paragraph just before and after each change. */
  paragraphs: DiffParagraph[]
  /** How many unchanged paragraphs were left out after the last one shown. */
  skipped_after?: number
}

export interface CompareResult {
  from_version: number
  to_version: number
  added: number
  deleted: number
  sections: SectionDiff[]
}

/** What the client's page shows. Nothing about other cycles or users. */
export interface ClientReviewView {
  /** The Arabic translation: shown right to left. */
  is_arabic: boolean
  content_language: ContentLanguage
  fiscal_year?: number | null
  company_name?: string | null
  cycle_name: string
  version_no: number
  /** The batch number when the link is a batch (batch delivery); empty for the report. */
  batch_no?: number | null
  /** Batch delivery: plan sections shown as "Coming in a later batch"; they take no comment. */
  later_sections?: string[]
  status: ReportShareStatus
  message?: string | null
  /** The version as the PM's report page draws it. Attachments have no file link. */
  report: FinalReport
  /** The designed document it prints from: cover, brand, type. */
  assembled: AssembledReport
  comments: ClientComment[]
  previous_comments: ClientComment[]
  decided_at?: string | null
  decision_note?: string | null
  contact_name?: string | null
  contact_email?: string | null
}

/** The query string that picks the English report or its Arabic translation. */
function reportParams(arabic: boolean): { report: "english" | "arabic" } {
  return { report: arabic ? "arabic" : "english" }
}

/** The state, share and resend routes also take a batch number (batch delivery); 0 = not a batch. */
function reviewParams(arabic: boolean, batch: number): { report: string } {
  if (batch) return { report: `batch_${batch}` }
  return reportParams(arabic)
}

/** Reads the file name the server chose from Content-Disposition. */
function fileNameFrom(header: string | undefined, fallback: string): string {
  const match = header?.match(/filename="?([^";]+)"?/i)
  return match ? match[1] : fallback
}

/** Saves a downloaded file through a temporary link. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = window.document.createElement("a")
  a.href = url
  a.download = filename
  window.document.body.appendChild(a)
  a.click()
  window.document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** A PDF download's error body is a Blob too; this reads its message. */
async function blobErrorMessage(err: unknown, fallback: string): Promise<string> {
  const data = (err as { response?: { data?: unknown } })?.response?.data
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text())
      if (typeof parsed?.detail === "string") return parsed.detail
    } catch {
      // Not JSON: fall through to the fallback.
    }
  }
  return fallback
}

/** One section of a batch as the client read it (from the batch's saved version). */
export interface BatchSentSection {
  section_code: string
  title: string
  type?: string
  content?: string | null
}

/** The text the server puts on plan sections not shared yet (review.LATER_BATCH_TEXT). */
const LATER_BATCH_TEXT = "Coming in a later batch."

export const reportReviewApi = {
  /**
   * Batch delivery: the sections of a batch's latest saved version, as the
   * client read them (the Builder's tab for an earlier batch). Leaves out the
   * plan sections the client saw as "Coming in a later batch".
   */
  batchSentSections: async (
    cycleId: string,
    batch: number,
    versionNo: number,
  ): Promise<BatchSentSection[]> => {
    const { data } = await apiClient.get<{ structured_content: BatchSentSection[] }>(
      `/pm/cycles/${cycleId}/report-review/versions/${versionNo}`,
      { params: { report: `batch_${batch}` } },
    )
    const sent: BatchSentSection[] = []
    for (const section of data.structured_content ?? []) {
      const text = (section.content ?? "").trim()
      if (section.type === "auto" || !text || text === LATER_BATCH_TEXT) continue
      sent.push(section)
    }
    return sent
  },

  state: async (cycleId: string, arabic = false, batch = 0): Promise<ReportReviewState> => {
    const { data } = await apiClient.get<ReportReviewState>(
      `/pm/cycles/${cycleId}/report-review`,
      { params: reviewParams(arabic, batch) },
    )
    return data
  },

  /** spark_internal only. */
  share: async (
    cycleId: string,
    body: { email: string; message?: string },
    arabic = false,
    batch = 0,
  ): Promise<ShareWithClientResult> => {
    // 120 s, not the default 30: sharing saves a snapshot and sends the email,
    // and a busy server took past 30 s while the share still went through
    // (Label Check run, 2026-12-17).
    const { data } = await apiClient.post<ShareWithClientResult>(
      `/pm/cycles/${cycleId}/report-review/share`,
      body,
      { params: reviewParams(arabic, batch), timeout: 120000 },
    )
    return data
  },

  /** spark_internal only. A new link; the old one stops working. */
  resend: async (cycleId: string, arabic = false, batch = 0): Promise<ShareWithClientResult> => {
    const { data } = await apiClient.post<ShareWithClientResult>(
      `/pm/cycles/${cycleId}/report-review/resend`,
      undefined,
      { params: reviewParams(arabic, batch) },
    )
    return data
  },

  /** The batch History: every batch sent to the client, newest first. */
  batchHistory: async (cycleId: string): Promise<BatchHistory> => {
    const { data } = await apiClient.get<BatchHistory>(
      `/pm/cycles/${cycleId}/report-review/batch-history`,
    )
    return data
  },

  /** What changed from a batch sent to the client to a version of the English report. */
  compareBatchToReport: async (cycleId: string, batch: number, version: number): Promise<CompareResult> => {
    const { data } = await apiClient.get<CompareResult>(
      `/pm/cycles/${cycleId}/report-review/batch-to-report-compare`,
      { params: { batch, version } },
    )
    return data
  },

  /** What changed between two batches sent to the client (from / to are batch numbers). */
  compareBatches: async (cycleId: string, from: number, to: number): Promise<CompareResult> => {
    const { data } = await apiClient.get<CompareResult>(
      `/pm/cycles/${cycleId}/report-review/batch-compare`,
      { params: { from, to } },
    )
    return data
  },

  compare: async (cycleId: string, from: number, to: number, arabic = false): Promise<CompareResult> => {
    const { data } = await apiClient.get<CompareResult>(
      `/pm/cycles/${cycleId}/report-review/compare`,
      { params: { from, to, ...reportParams(arabic) } },
    )
    return data
  },

  /** Downloads one kept version as a PDF. */
  /** One kept version as the designed Word file (internal users). */
  downloadWord: async (cycleId: string, versionNo: number, arabic = false): Promise<void> => {
    try {
      const response = await apiClient.get(
        `/pm/cycles/${cycleId}/report-review/versions/${versionNo}/docx`,
        { responseType: "blob", timeout: 180000, params: reportParams(arabic) },
      )
      const name = fileNameFrom(response.headers?.["content-disposition"], `Report_v${versionNo}.docx`)
      saveFile(response.data as Blob, name)
    } catch (err) {
      throw new Error(await blobErrorMessage(err, "Couldn't make the Word file."))
    }
  },

  /** A batch the client got, as the designed Word file (the batch History's Word button). */
  downloadBatchWord: async (cycleId: string, batchNo: number): Promise<void> => {
    try {
      const response = await apiClient.get(
        `/pm/cycles/${cycleId}/report-review/batches/${batchNo}/docx`,
        { responseType: "blob", timeout: 180000 },
      )
      const name = fileNameFrom(response.headers?.["content-disposition"], `Batch_${batchNo}.docx`)
      saveFile(response.data as Blob, name)
    } catch (err) {
      throw new Error(await blobErrorMessage(err, "Couldn't make the Word file."))
    }
  },
}

/** The client's calls. No auth anywhere: the token is the credential. */
export const clientReportReviewApi = {
  view: async (token: string): Promise<ClientReviewView> => {
    const { data } = await publicClient.get<ClientReviewView>(
      `/report-review/${encodeURIComponent(token)}`,
    )
    return data
  },

  /** A comment on one section, or on the whole report when sectionCode is null. */
  addComment: async (token: string, body: string, sectionCode: string | null = null): Promise<ClientComment[]> => {
    const { data } = await publicClient.post<{ comments: ClientComment[] }>(
      `/report-review/${encodeURIComponent(token)}/comments`,
      { body, section_code: sectionCode },
    )
    return data.comments
  },

  editComment: async (token: string, commentId: string, body: string): Promise<ClientComment[]> => {
    const { data } = await publicClient.patch<{ comments: ClientComment[] }>(
      `/report-review/${encodeURIComponent(token)}/comments/${commentId}`,
      { body },
    )
    return data.comments
  },

  deleteComment: async (token: string, commentId: string): Promise<ClientComment[]> => {
    const { data } = await publicClient.delete<{ comments: ClientComment[] }>(
      `/report-review/${encodeURIComponent(token)}/comments/${commentId}`,
    )
    return data.comments
  },

  submit: async (
    token: string,
    body: { decision: "approve" | "request_changes"; note?: string },
  ): Promise<ClientReviewView> => {
    const { data } = await publicClient.post<ClientReviewView>(
      `/report-review/${encodeURIComponent(token)}/submit`,
      body,
    )
    return data
  },

  downloadPdf: async (token: string): Promise<void> => {
    try {
      const response = await publicClient.get(
        `/report-review/${encodeURIComponent(token)}/pdf`,
        { responseType: "blob", timeout: 120000 },
      )
      const name = fileNameFrom(response.headers?.["content-disposition"], "Annual_Report.pdf")
      saveFile(response.data as Blob, name)
    } catch (err) {
      throw new Error(await blobErrorMessage(err, "Couldn't make the PDF. Please try again."))
    }
  },
}
