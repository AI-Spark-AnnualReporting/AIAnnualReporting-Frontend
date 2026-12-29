// `spark_internal` is Spark's own staff, arriving from Centriyon. They are not
// a department, a PM or an HOD — they open any of those workspaces as
// themselves, with their own full permissions. Which workspace they are in is
// therefore a function of the URL, not of the role (see AppShell).
export type UserRole =
  | "admin"
  | "project_manager"
  | "hod"
  | "department_user"
  | "spark_internal"
export type UserStatus = "active" | "inactive" | "pending" | "suspended"
export type CycleStatus = "draft" | "active" | "completed" | "archived" | "closed"
export type SessionStatus =
  | "assigned"
  | "hod_curation"
  | "not_started"
  | "in_progress"
  | "submitted"
  | "approved"
  | "reopened"

export type PMReviewAction = "approved" | "rejected" | "reopened"

// ── Company profile & report sections ──────────────────────────────────────
export type CompanyProfile = "listed" | "private"
export type Sector = "bank" | "insurance" | "general" | "reit" | "finance_co"
export type ContentLanguage = "english" | "arabic"
export type SectionMode = "generate" | "attach" | "auto" | "manual" | "extract" | "analyze"
// The subset a PM actually picks on the plan screen. "attach" is embed-a-file-as-filed
// (no catalogue row uses it) and "auto" is drawn by the renderer, so neither is offered.
export const PICKABLE_SECTION_MODES = ["generate", "extract", "manual"] as const
export type PickableSectionMode = (typeof PICKABLE_SECTION_MODES)[number]
// "custom" is not a catalogue layer — the backend reports it for a
// PM-authored section, which has no catalogue row to take a layer from.
export type SectionLayer = "common" | "cma" | "sector" | "optional" | "custom"
export type SectionStatus = "pending" | "drafting" | "locked"
// Analyze-mode only (null for other modes):
//   "ready"   → findings present in `content`.
//   "pending" → analysis not run yet.
//   "no_data" → a run was attempted but found nothing to analyze.
export type SectionAnalysisState = "ready" | "pending" | "no_data"

export interface User {
  id?: string
  user_id: string
  email: string
  full_name: string
  role: UserRole
  status: UserStatus
  // The user's company (UUID). Present for PMs/admins via /auth/me; used to
  // scope company-level endpoints like previous manual sections.
  company_id?: string | null
  department?: string | null
  department_id?: string | null
  // Which platforms this user can access, e.g. ["spark_studio", "centriton_dashboard"].
  // "spark_studio" (this app) is effectively always present; "centriton_dashboard" is
  // conditional per user and gates the "Back to Centriyon Dashboard" nav button.
  apps?: string[]
  phone?: string | null
  created_at?: string
  updated_at?: string
  last_login?: string | null
  email_verified?: boolean
}

export interface AuthTokens {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
}

export interface LoginResponse extends AuthTokens {
  success: boolean
  message: string
  user_id: string
  email: string
  full_name: string
  role: UserRole
}

export interface Department {
  /** Some backends return "id", others "department_id" — support both */
  id?: string
  department_id?: string
  department_code: string
  department_name: string
  description?: string
  is_active: boolean
  /** True for pre-seeded/system departments that were pre-loaded by the platform */
  is_system?: boolean
  created_at: string
  initial_prompt?: string
  system_prompt?: string
}

export interface Cycle {
  id: string
  cycle_name: string
  fiscal_year: number
  start_date: string
  end_date: string
  submission_deadline: string
  questions_deadline?: string | null
  status: CycleStatus
  project_manager_id?: string
  pm_name?: string
  kickoff_brief?: string
  enriched_context?: string
  total_departments?: number
  submitted_count?: number
  created_at: string
  // Company profile — null on pre-existing cycles created before this field existed
  company_profile: CompanyProfile | null
  sector: Sector | null
  is_shariah: boolean
  has_subsidiaries: boolean
  has_sukuk: boolean
  content_language: ContentLanguage
  // Batch delivery (Spark only). Null/missing = not chosen yet = today's flow.
  delivery_mode?: DeliveryMode | null
}

/** How Spark builds the report: all at once (today's flow) or in batches. */
export type DeliveryMode = "all_at_once" | "batches"

// Source document attached to an attach-mode section.
export interface AttachmentInfo {
  document_id: string
  filename: string
  file_type: string
  file_size: number
  uploaded_at: string
}

// A resolved report section, enriched via the section-definitions join.
export interface CycleReportSection {
  section_code: string
  title: string
  layer: SectionLayer
  // "" for a PM-authored section: no catalogue row, so no content_source.
  content_source: "narrative" | "structured" | "financials" | "composite" | ""
  mode: SectionMode
  // false = nobody has chosen this section's mode yet, so `mode` is only a
  // placeholder. The plan screen renders the picker EMPTY and blocks Continue
  // until the PM decides. Sections the extraction-time classifier was at least
  // 95% sure about arrive true and preselected.
  mode_confirmed: boolean
  status: SectionStatus
  display_order: number
  ai_allowed: boolean
  // Attach-mode state. Populated for attach sections; benign defaults elsewhere.
  verified: boolean
  locked_at: string | null
  attachment: AttachmentInfo | null
  // The section body as raw Markdown, and the single source of truth for it.
  // Populated after the LLM pass for generate/analyze sections; null on pending
  // generate sections and irrelevant for attach/auto. The PM hand-edits this
  // string directly — the server normalises any `#`/`##` heading in it to `###`
  // on save, so the echoed value can differ from what was typed.
  content: string | null
  // Analyze-mode only: the analyze pipeline's state. Null/omitted for other
  // modes and for older responses (treat missing as "pending").
  analysis_state?: SectionAnalysisState | null
  // How the AI lays out a generate-mode section. Null/missing = the PM has not
  // chosen yet; the card says "Choose writing style" and the AI writes it as
  // paragraphs, which is how every section was written before the choice.
  writing_style?: WritingStyle | null
  // Batch delivery: 1 = Batch 1 (written from the brief and concept messages),
  // 2+ = written from departments. Null/missing = not in a batch.
  batch_no?: number | null
  /** Batch delivery: the text it had in each earlier batch, by batch number. Null = never moved. */
  batch_texts?: Record<string, string> | null
  // Codes of the departments the section is written from.
  feeders?: string[]
  // Batch delivery, "Drafted for you" sections: the text the draft started
  // from (last year's) and where it came from. Null/missing = none.
  base_source?: BaseTextSource | null
  base_text?: string | null
  base_file_name?: string | null
  base_fiscal_year?: number | null
  /** Chairman's / CEO's statement or About the Company, found by the backend (also by title in a company's own outline). Batch 1 drafts it from last year's text. */
  drafted_for_you?: boolean
  /** The Builder offers "Draft it for me": Chairman's / CEO's statement or another leader's message (e.g. CFO's Review), decided by the backend. */
  assisted_statement?: boolean
  // Figures kept from last year that are still in the text: the PM checks them.
  carried_over_figures?: string[]
  // Figures from last year the draft left out (this year gave no new value).
  dropped_figures?: string[]
}

/**
 * Where a "Drafted for you" section's starting text came from. "previous_report"
 * is the previous annual report the client uploaded; "previous_cycle" is an
 * approved report made in this app. The newer of the two is used.
 */
export type BaseTextSource = "previous_cycle" | "previous_report" | "company_description" | "upload"

/** Paragraphs (the default), bullet points, or the AI chooses. */
export type WritingStyle = "paragraphs" | "bullets" | "ai"

export interface ResolveSectionsResponse {
  success: boolean
  cycle_id: string
  sections_created: number
  sections: CycleReportSection[]
}

// ──────────────────────────────────────────────────────────────────────
// Stage 6 — Plan Review Screen
// The AI-generated plan: a headline, themes, and per-section feeders.
// `feeders` is the routing map the PM reviews and edits.
// ──────────────────────────────────────────────────────────────────────

export interface ReportTheme {
  title: string
  description: string
}

export interface FeederMapEntry {
  section_code: string
  title: string
  departments: string[] // department codes
  // Extract-mode entries also carry their mode and whether a source document
  // has been uploaded yet — both sources are optional and independent.
  mode?: SectionMode
  document_uploaded?: boolean
}

export interface PlanResponse {
  cycle_id: string
  headline: string | null
  themes: ReportTheme[]
  plan_generated_at: string | null
  feeders: FeederMapEntry[]
  // Server-side blueprint lock. Once `sections_locked` is true the plan is
  // frozen: sources, ordering, optional sections, themes/headline, and
  // regeneration are all rejected (409) by the backend. One-way — no unlock.
  sections_locked: boolean
  sections_locked_at: string | null
  sections_locked_by: string | null
  /** Departments added to the cycle after this plan was made. */
  departments_added_after_plan?: string[]
}

/**
 * Sign-off state of a cycle's annual report, from GET /pm/cycles/{id}/approval.
 *
 * Read from the shared `reports` row, which the Communication Hub reviewer also
 * writes — so a Hub approval shows up here without any extra plumbing.
 */
export interface ReportApproval {
  cycle_id: string
  // The shared reports.id. Null until the report has been assembled — it is what
  // <ReportHubPanel> needs, so the Hub rail only renders once this exists.
  report_id: string | null
  // draft | in_review | pending_approval | approved | locked | published
  status: string
  approved_at: string | null
  // Full name of the approver, display only.
  approved_by: string | null
  // True once signed off. Every section / plan / assemble write then 409s.
  locked: boolean
  // Assembled and not yet signed off.
  can_approve: boolean
  // Latest report_versions label, e.g. "v1". Null until approved.
  version: string | null
}

export interface AvailableOptionalSection {
  section_code: string
  title: string
  layer: SectionLayer
  // "optional" = always optional; "required" = a required section that was removed
  // from this cycle and can be re-added.
  tag: "optional" | "required"
  // True for the company's OWN sections (read from their report, or typed by a PM).
  // Only these can be permanently deleted — a shared catalogue section belongs to
  // every company on the platform.
  is_company_section: boolean
}


// ──────────────────────────────────────────────────────────────────────
// Stage 8 — Assemble & Final Report
// ──────────────────────────────────────────────────────────────────────

export interface AssemblyReadiness {
  cycle_id: string
  total: number
  /** Sections that would appear in the report — i.e. have something in them. */
  ready: number
  /** False only when nothing has been written anywhere. Empty sections no
   *  longer block: they are listed below and left out of the report. */
  can_assemble: boolean
  incomplete_sections: Array<{
    section_code: string
    title: string
    layer: SectionLayer
  }>
  /** A report was assembled and a section has changed since — the assembled
   *  report is a snapshot, so it no longer matches the cycle. Re-assembling
   *  requires refresh=true; without it the server returns the stored one. */
  stale?: boolean
  has_final_report: boolean
  final_report_generated_at: string | null
}

export interface FinalReportSection {
  type: "narrative" | "attachment" | "auto"
  section_code: string
  title: string
  order: number
  // Authoritative top-level section number from the backend's canonical
  // numbering scheme (e.g. "9"). null for auto sections (cover/TOC). The
  // hierarchical numbers (incl. sub-headings) live in FinalReport.outline; this
  // flat field is the top-level fallback when no outline is present.
  number: string | number | null
  content?: string
  document?: {
    document_id: string
    filename: string
    file_type: string
    file_size?: number
  }
}

// One heading in the report's canonical outline, in document order. `number` is
// the hierarchical label ("9", "9.1", "10.1"); `level` is 1 for top-level
// sections and 2+ for sub-headings. Computed by the same backend code that
// numbers the DOCX/PDF, so the web preview can't drift from the document.
export interface OutlineEntry {
  level: number
  number: string
  title: string
}

export interface FinalReport {
  cycle_id: string
  headline: string | null
  executive_summary: string | null
  word_count: number
  status: string
  generated_at: string | null
  sections: FinalReportSection[]
  // Flat, document-order list of every numbered heading (Executive Summary
  // through the last sub-heading). Optional — absent on older backends, in
  // which case the preview falls back to the per-section `number` field.
  outline?: OutlineEntry[]
  // The last Validate-report run, or null. The server drops it when it predates
  // the current assembly, so what arrives here is always about this document.
  validation?: import("@/lib/api/pm").ReportValidation | null
  // True when a validation exists but describes an earlier assembly, so the
  // server withheld it. Tells "re-assembled since it was checked" apart from
  // "never checked" - both arrive with `validation` null, and only one of them
  // means the Validation Report page has just dropped out of the export.
  validation_stale?: boolean
  // Arabic translation only: the cover's lines in Arabic (company_name, title,
  // headline, period_label, footnote). Absent on the English report.
  cover_values?: Record<string, string> | null
}

// Readiness of a cycle to enter the Report Builder.
export interface BuildReadiness {
  sections_resolved: boolean
  sections_total: number
  departments_total: number
  departments_approved: number
  all_approved: boolean
  status_breakdown: Record<string, number>
  can_build: boolean
  // Where "Open Report Builder" lands (lib/reportBuilderDestination.ts).
  plan_locked?: boolean
  findings_locked?: boolean
  report_assembled?: boolean
  report_approved?: boolean
  // Batch delivery: "batches" opens the builder once Batch 1 has sections.
  delivery_mode?: DeliveryMode | null
}

export interface BriefQuality {
  quality: "low" | "acceptable" | "good"
  total: number
  length_score?: number
  specificity_score?: number
  cycle_relevance_score?: number
  missing: string[]
  suggestion: string
}

export interface KickoffBriefResponse {
  success: boolean
  message: string
  cycle_id: string
  departments_processed: number
  used_document_context?: boolean
  brief_quality?: BriefQuality
  warning?: string
  enrichment_applied?: boolean
  /** Departments whose questions couldn't be generated; they can Try again. */
  failed_departments?: string[]
}

export interface CycleOverview {
  cycle: {
    id: string
    cycle_name: string
    status: CycleStatus
  }
  stats: {
    total_departments: number
    assigned: number
    not_started: number
    in_progress: number
    submitted: number
    approved: number
    reopened: number
    completion_rate: number
  }
  departments: SessionSummary[]
  /** The cycle's Project Manager is a Spark user (question learning applies). */
  spark_cycle?: boolean
}

export interface SessionSummary {
  session_id: string
  department_id: string
  department_name: string
  department_code: string
  user_id?: string
  user_name?: string
  user_email?: string
  hod_user_id?: string
  hod_name?: string
  status: SessionStatus
  progress_percentage: number
  submitted_at?: string
}

/** One row of GET /pm/cycles/{id}/sessions. */
export interface CycleSession extends SessionSummary {
  question_count: number
  pending_question_count: number
  answered_count: number
  /** The client step; null when the questions were never sent to the client. */
  client_status: "pending" | "responded" | "approved" | null
}

export interface Question {
  question_id: string
  question: string
  order: number
  /** Added by the Lead after Assign & send; shown as "New from your Lead". */
  added_after_assign?: boolean | null
}

export interface Answer {
  question_id: string
  question: string
  answer: string
  ai_suggestion?: string | null
  /** "found" while the answer is still the one read from the documents. */
  extraction_status?: string | null
  answered_at?: string
}

export interface Session {
  session_id: string
  cycle_id: string
  department_id: string
  department_name: string
  /** Not always present depending on backend version — used to build the "{code} Lead" label. */
  department_code?: string
  content_language?: ContentLanguage
  user_id?: string
  status: SessionStatus
  // Furthest workflow step reached; only moves forward (questions_viewed,
  // documents_uploaded, answers_extracted, answers_in_progress, ...).
  current_step?: string | null
  progress_percentage: number
  questions: Question[]
  answers: Answer[]
  // The last raw AI output. Provenance only — never carries user edits.
  ai_generated_draft?: string | null
  // The user's working draft: exactly what the draft editor shows. Written by
  // generate-draft (alongside ai_generated_draft) and by PUT .../draft, and
  // nulled on finalize. Read it through `draftContent()` in lib/session.ts,
  // never directly — the fallback order is what makes reopen correct.
  draft_content?: string | null
  final_submission?: string | null
  submitted_at?: string | null
  review_notes?: string | null
  reviewed_at?: string | null
  // Staleness clocks. Compare answers_updated_at against the other two to tell
  // whether the outline/draft were built from answers the user has since
  // changed — see isOutlineStale/isDraftStale in lib/session.ts. Null on
  // sessions predating the backend change (not backfilled), which correctly
  // reads as "no warning".
  answers_updated_at?: string | null
  outline_generated_at?: string | null
  draft_generated_at?: string | null
  // The headings built from the answers; null until they are generated.
  content_outline?: SessionOutline | null
  // Position in the department flow. Informational only: editing is gated on
  // session status (see lib/session.ts), never on this.
  step?: string
}

// ── Department session outline (built from answers, before draft) ───────────
// Distinct from the PM-side FinalReport `OutlineEntry` above. The department
// user may rename headings/subheadings (title), never add/remove/reorder them.
// `ai_title` is the original AI-generated label used by the reset control.
//
// IMPORTANT: the backend types this blob as a free-form object and does not
// validate it — the shape is whatever the LLM emitted. Anything not strictly
// required to render is optional here and callers must null-guard. Treating this
// interface as a guarantee has already caused one production crash.
export interface OutlineSubheading {
  id: string
  order: number
  title: string
  ai_title: string
}

export interface OutlineHeading {
  id: string
  order: number
  title: string
  ai_title: string
  subheadings?: OutlineSubheading[]
}

export interface SessionOutline {
  version: number
  headings: OutlineHeading[]
}

export interface DepartmentDashboard {
  /** Top-level user info returned by GET /department/dashboard */
  user_id: string
  user_name: string
  /** Assignments replaces the old "active_sessions" field */
  assignments: {
    session_id: string
    cycle_id: string
    department_id: string
    department_name: string
    department_code: string
    cycle_name: string
    fiscal_year: number
    submission_deadline: string
    questions_deadline?: string | null
    status: SessionStatus
    progress_percentage: number
    has_questions: boolean
    review_notes?: string | null
    content_language?: ContentLanguage
    /** Session last-modified timestamp — drives the "Last Modified" sort. */
    updated_at?: string
  }[]
  total_assignments: number
  pending_count: number
  submitted_count: number
  /** Optional — may not be present in all backend versions */
  notifications?: {
    id: string
    type: string
    message: string
    created_at: string
    is_read: boolean
  }[]
}

export interface Notification {
  id: string
  notification_type: string
  type?: string
  title?: string
  message: string
  priority?: "normal" | "high" | "urgent" | "critical"
  /** What `related_id` points at — "session", "cycle", "report". Returned by
   *  the backend (NotificationResponse.related_type) but was never declared
   *  here. Needed to tell a report-readiness row and Centriton's board-index
   *  warning (identified by ("report", <report id>)) apart from any other
   *  "alert". "session_claims" marks a failed fact read, which the bell turns
   *  into a click-to-retry row instead of a link. */
  related_type?: string | null
  related_id?: string
  action_url?: string
  created_at: string
  is_read: boolean
}

export interface NotificationListResponse {
  notifications: Notification[]
  total: number
  unread_count: number
}

export interface NotificationUnreadCountResponse {
  unread_count: number
}

export interface NotificationMarkReadResponse {
  success: boolean
  message: string
}

export interface PMDashboard {
  active_cycles: {
    id: string
    cycle_name: string
    fiscal_year?: number
    status?: string
    submission_deadline?: string
    total_departments: number
    submitted_count: number
    /** Per-status counts computed from the real GET /pm/cycles/{id}/sessions endpoint */
    in_progress_count?: number
    not_started_count?: number
    reopened_count?: number
    /** Average of every department's progress_percentage across the cycle */
    completion_rate: number
    /** Cycle last-modified timestamp — drives the "Last Modified" sort. */
    updated_at?: string
  }[]
  pending_reviews: number
  /** Historic behaviour: the source list was capped at 10 before being counted — preserved as-is. */
  recent_submissions_count: number
}

export interface AdminStats {
  total_users: number
  active_users: number
  pending_users: number
  inactive_users: number
  by_role: {
    admin: number
    project_manager: number
    department_user: number
  }
  active_cycles?: number
  total_departments?: number
}

export interface Document {
  id: string
  document_id: string
  filename: string
  file_type: string
  file_size: number
  created_at: string
}

export type DocumentPurpose =
  | "kickoff"
  | "reference"
  | "submission"
  | "supporting"
  | "template"

// A row from GET /knowledge-base/documents. Every nullable field below can be
// null for deleted/unlinked records — render with fallbacks.
export interface KBDocument {
  id: string
  document_id: string
  filename: string
  file_type: string
  file_size: number
  document_purpose: DocumentPurpose | null
  user_id: string | null
  uploader_name: string | null
  department_id: string | null
  department_name: string | null
  cycle_id: string | null
  cycle_name: string | null
  created_at: string
}

// GET /knowledge-base/documents/{id} — single-document metadata. Unlike the
// list row this carries word_count but not the resolved *_name fields.
export interface KBDocumentDetail {
  id: string
  document_id: string
  filename: string
  file_type: string
  file_size: number
  user_id: string | null
  cycle_id: string | null
  department_id: string | null
  document_purpose: DocumentPurpose | null
  word_count: number
  created_at: string
}

// GET /knowledge-base/documents/{id}/text
export interface KBDocumentText {
  success: boolean
  document_id: string
  text: string
  word_count: number
}

export interface KBListResponse {
  success: boolean
  documents: KBDocument[]
  // Full count before pagination — drive the pager off this, not documents.length.
  total: number
  page: number
  page_size: number
}

export interface KBDownloadResponse {
  success: boolean
  document_id: string
  filename: string
  download_url: string
  expires_in: number
}

export interface ApiError {
  error: string
  message: string
  details?: Record<string, unknown>
}

export interface PaginatedResponse<T> {
  success: boolean
  total: number
  page: number
  page_size: number
  total_pages: number
  items?: T[]
}
