import type { QuestionStyle } from "@/components/pm/question-style-choice"
import apiClient from "./client"
import {
  Session, KickoffBriefResponse, SessionStatus,
  BuildReadiness, CycleReportSection,
  PlanResponse, ReportTheme, AvailableOptionalSection,
  AssemblyReadiness, FinalReport, ReportApproval, SectionMode,
  ContentLanguage, WritingStyle, DeliveryMode, BaseTextSource, CycleSession,
} from "@/types"

/** Batch 1: what one "Drafted for you" section starts from. */
export interface BaseTextStatus {
  section_code: string
  title: string
  // "missing" = no last-year text: the PM must upload it before Batch 1.
  state: BaseTextSource | "missing"
  text: string | null
  fiscal_year: number | null
  file_name: string | null
  word_count: number
}

// ---------------------------------------------------------------------------
// Pre-build draft checks
// The PM runs these from the Report Builder card once every department is
// approved and before the builder opens — the last point at which a correction
// still reaches the generated report.
// ---------------------------------------------------------------------------

// One department's side of a finding. `sentence` is verbatim from that
// department's submission, which is what makes the inline edit safe: the
// backend replaces this exact string.
export interface FindingSide {
  session_id: string
  department: string
  sentence: string
  // Which copy of this sentence, when the draft repeats it verbatim. Sent back
  // untouched on resolve so the backend edits the flagged one.
  occurrence: number
  // Populated on a figure_conflict, from the claim behind the sentence.
  value?: string | null
  period?: string | null
  // company | department. Shown on the finding so a wrong call by the model is
  // obvious to the PM, who can clear it in one click.
  scope?: string | null
  // What this department was asked. Often the reason two figures differ.
  question?: string | null
}

// One fact a department stated, read out of its ANSWERS - never its draft,
// which is model-written from those same answers.
/** What a Validate-report run found. Only figures_traced/figures_total is ever
 *  printed in the annual report; the rest are model judgements and stay on the
 *  PM's screen. */
export interface CoverageStat {
  title: string
  sections: number
  percent: number
}

export interface ReportValidation {
  figures_total: number
  figures_traced: number
  // Which of the two recorded sources each figure matched. Absent on a
  // validation stored before documents were checked, which is why the panel
  // and the statement both fall back to the plain ratio without it.
  figures_by_source?: {
    submission: number
    document: number
    // Typed by the PM by hand. Absent on validations stored before it existed.
    pm?: number
    neither: number
  } | null
  // context is the sentence the figure sits in. Optional: validations stored
  // before it was captured have the bare value only.
  // Every finding carries `key`, sent back to ignore it. Absent on
  // validations stored before Ignore existed.
  untraced: { section_code: string; title: string; value: string; context?: string; key?: string }[]
  instruction_text: { section_code: string; title: string; line: string; marker: string; key?: string }[]
  voice: { section_code: string; title: string; phrase: string; key?: string }[]
  preferred_words: Record<string, number>
  // The house style this run was judged against, kept with the verdict rather
  // than read back from the company later - brand_voice is edited over time,
  // and a finding made under one rule set must not be explained by another.
  // Null when the company stores no style at all.
  tone_rules?: {
    person: string
    register: string
    sentence_style: string
    tone_adjectives: string[]
    banned_words: string[]
    preferred_words: string[]
    do: string[]
    dont: string[]
  } | null
  // `sections`: which section carries which value. Absent on validations
  // stored before the fix workflow, which then offer no Edit buttons.
  conflicts: {
    measure: string
    detail: string
    sections?: { section_code: string; title: string; value: string }[]
    key?: string
  }[]
  redundancy: { sections: string[]; detail: string; key?: string }[]
  brief_gaps: { ask: string; detail: string; key?: string }[]
  // How many explicit asks the brief made in all, so the gaps can be read as a
  // share. Null when the judgement gave no usable count, and on any validation
  // stored before it was asked for.
  brief_asks_total?: number | null
  // Every ask the brief made, covered or not, and which section covers it.
  // Empty on a validation stored before the covered ones were named - at full
  // coverage there are no gaps, and without this a card reading "7 of 7"
  // cannot say seven of what.
  brief_asks?: { ask: string; covered?: boolean; where?: string; detail?: string }[]
  emphasis: { primary_leads?: boolean; detail?: string; missing?: string[] } | null
  // How much of the report carries each concept message, and the house style.
  // Counted over the sections that were read, never the whole report. Null on a
  // validation stored before coverage was measured.
  coverage?: {
    sections_checked: number
    // Per metric, because they are not scored over the same sections: an
    // auditor's report carries neither the brand theme nor the house style, and
    // a risk disclosure is governed by the house style but is no place for a
    // theme. Absent on a validation stored before that was asked.
    concept_sections?: number
    tone_sections?: number
    // What was left out of those bases, and what the section is for.
    excluded?: {
      section_code: string
      title: string
      purpose: string
      concept: boolean
      tone: boolean
    }[]
    // Null when no message is marked primary, which one live cycle is.
    primary: CoverageStat | null
    secondary: CoverageStat[]
    secondary_any: { sections: number; percent: number }
    // Null when the company stored no house style. It must not score: with no
    // rules nothing can be flagged, so every such company would read 100%.
    tone: { sections: number; percent: number } | null
  } | null
  // Sections the model never returned a verdict for. NOT the same as clean —
  // nobody looked at these.
  sections_unchecked: string[]
  sections: Record<string, {
    title?: string
    covers?: string
    concept?: string
    // Which concept messages this section carries, by title. The evidence
    // behind the coverage percentages.
    concepts?: string[]
    unsupported?: { label: string; detail: string }[]
    // Every figure the section states, named by the measure it belongs to.
    // Counting the distinct measures is what gives the conflict check a base.
    figures?: { label?: string; value?: string; measure?: string }[]
    // Whether the concept / tone checks apply to this section at all.
    applies?: { concept?: boolean; tone?: boolean }
    // A table-only section, never read by the AI.
    data_only?: boolean
  }>
  validated_at: string
  // false on an external report (Annual Report Validator), which has no
  // sources to trace figures to. Absent on older results, which all traced.
  figure_tracing?: boolean
  // External report only: checks that didn't run because their input held
  // nothing usable (e.g. a concepts file with no messages), with the reason.
  skipped?: { check: string; file: string | null; reason: string }[]
  // The uploaded file's name, on an external report only.
  filename?: string
  // Sections the PM edited since this check (own report, from the stored
  // per-section fingerprints). Absent on older validations and fresh runs.
  edited_since_check?: string[]
  // House-style phrases still in those edited sections, lowercased. A
  // house-style row shows Fixed only when none of its phrases is left.
  voice_left?: Record<string, string[]>
  // A fingerprint of each section's text when checked (own report only).
  section_hashes?: Record<string, string>
  // The section the PM sent each uncovered brief ask or concept message to,
  // keyed by its text. Cleared by the next validation run.
  chosen_sections?: Record<string, string>
  // Findings the PM ignored, by key.
  ignored?: Record<string, IgnoredFinding>
  // Sections with changes since this check that Undo can take back, by
  // section code. The old texts stay on the server. Cleared by the next
  // validation run.
  undo_changes?: Record<string, UndoChange>
}

// The changes Undo can take back in one section, and the last of them.
export interface UndoChange {
  // How many changes are kept (at most 10).
  count: number
  // The last change, e.g. "Refined with AI" or "Edited by hand".
  what: string
  by: string
  at: string | null
}

// One kept change in the Undo pop-up, with the section text from just before
// it. Loaded only when the pop-up opens.
export interface UndoHistoryEntry {
  what: string
  by: string
  at: string | null
  text: string | null
}

// A finding the PM ignored, kept out of every later validation until one of
// its sections is edited. `findings` are the finding(s) as they stood (a word
// used twice in a section is one ignore, two findings); empty for a concept
// message, which has no list in the result.
export interface IgnoredFinding {
  kind: string
  findings: {
    measure?: string
    detail?: string
    sections?: (string | { section_code: string; title?: string })[]
    section_code?: string
    title?: string
    phrase?: string
    value?: string
    line?: string
    ask?: string
  }[]
  by: string
  at: string
}

// One section the AI suggests for a brief ask or concept message nothing covers.
export interface SectionSuggestion {
  section_code: string
  title: string
  reason: string
}

// House-style rules, in the shape the backend stores as companies.brand_voice.
export interface ToneRules {
  person: string
  register: string
  sentence_style: string
  tone_adjectives: string[]
  banned_words: string[]
  preferred_words: string[]
  do: string[]
  dont: string[]
}

// What the user gives the Annual Report Validator. Everything is required;
// the brief, concept messages and tone may be typed/pasted or uploaded as a
// file. Tone has no typed/structured path like concepts does - paste and
// file both arrive as free text, which the server always reads with the
// model (see ToneRules, the shape it comes back as once read).
export interface ExternalReportInput {
  report: File
  brief: string
  // Used by the server only when `brief` is empty.
  briefFile: File | null
  // No title to type - the server draws a short one from the message when
  // none is given.
  concepts: { message: string }[]
  // Used by the server only when `concepts` is empty.
  conceptFile: File | null
  // A pasted house-style guide.
  toneText: string
  // Used by the server only when `toneText` is empty.
  toneFile: File | null
}

// A validation running in the background (GET /pm/validation-jobs/{id}).
export interface ValidationJob {
  job_id: string
  status: "running" | "completed" | "failed"
  // What it is doing now, while running.
  stage: string | null
  validation: ReportValidation | null
  error: string | null
  // Whether "Validate again" can re-run it without a new upload. False for a
  // run that failed while reading its inputs (nothing was saved to reuse).
  retryable?: boolean
}

// One row of GET /pm/validation-jobs (list) - lightweight, so the list of
// past runs doesn't pull the full validation payload for every one. `score`
// is the same weighted "Overall" percentage the results panel shows,
// computed server-side; null until the run completes.
export interface ValidationJobSummary {
  job_id: string
  filename: string
  status: "running" | "completed" | "failed"
  created_at: string
  score: number | null
  error: string | null
  // Same meaning as ValidationJob.retryable.
  retryable?: boolean
}

// An Arabic translation running in the background (GET /pm/translation-jobs/{id}).
export interface TranslationJob {
  job_id: string
  // "timeout" = the run was stuck for over 15 minutes and was given up.
  status: "running" | "completed" | "failed" | "timeout"
  // "brief" while the shared instruction sheet is written, then "translate".
  stage: "brief" | "translate" | null
  // Sections finished / in all, while translating.
  done: number | null
  total: number | null
  error: string | null
}

// One Report Builder section's upload being translated into the cycle's language
// (GET /pm/cycles/{id}/sections/{code}/translation). Only a translation of the
// file attached NOW is reported, so replacing or removing the file gives "none".
export interface SectionTranslation {
  // "completed" = the section's text is the AI translation of `filename`.
  status: "none" | "running" | "completed" | "failed" | "timeout"
  job_id: string | null
  // The attached file this state is about (null for "none"). Compare it with
  // the section's attachment: a state for another file is stale.
  document_id: string | null
  // "brief" while the term sheet is written, then "translate".
  stage: "brief" | "translate" | null
  filename: string | null
  error: string | null
  translated_at: string | null
}

const JOB_POLL_MS = 3000

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface DepartmentClaim {
  id: string
  text: string
  metric?: string | null
  // A numeric string, or null for a fact with no number. Non-numeric facts are
  // kept: without them every ordinary draft sentence would look unsupported.
  value?: string | null
  unit?: string | null
  period?: string | null
  // Only company-scoped facts are compared across departments.
  scope: string
  question_id?: string | null
  // What another department said that disagrees with this fact. Null means
  // nothing disagrees — which only reads as "no issue" once the drafts have
  // actually been analyzed (see findings_checked_at on the response).
  dispute?: string | null
  /** "edited" = Spark corrected it, "added" = Spark wrote it. */
  origin?: "ai" | "edited" | "added"
  /** An edited fact as the AI first wrote it. */
  original_text?: string | null
}

/** A fact as Spark wants it to read: sent whole, to add or to correct one. */
export type DepartmentClaimInput = Pick<
  DepartmentClaim,
  "text" | "metric" | "value" | "unit" | "period" | "scope" | "question_id"
>

/** One of the department's answers, to compare its facts with. */
export interface DepartmentAnswerSource {
  question_id: string
  question: string
  answer: string
}

export interface DepartmentClaimsGroup {
  session_id: string
  department: string
  claims: DepartmentClaim[]
  sources?: DepartmentAnswerSource[]
  // null means this department's claims were never read - extraction failed, or
  // the cycle predates the feature. The page offers Read facts.
  extracted_at: string | null
  /** Distinct figures in the answers that no fact carries; above 0 = the
   *  fact list may be short. */
  figures_not_in_facts?: number
  /** Read again after approval: the page stops offering another re-read. */
  facts_reread?: boolean
}

export interface DepartmentClaimsResponse {
  success: boolean
  cycle_id: string
  departments: DepartmentClaimsGroup[]
  total_claims: number
  // When the drafts were last analyzed. Null means never, which is what
  // separates "no issue found" from "nothing has checked yet".
  findings_checked_at?: string | null
}

// What the PM did about a finding. `from` is the pre-correction sentence — the
// only record that an approved submission was edited, since the department and
// its HOD are not notified.
export interface FindingResolution {
  session_id: string | null
  action: "edited" | "removed" | "accepted"
  // The submission exactly as it stood before this edit, so Undo can restore
  // it verbatim. Absent on findings resolved before Undo existed.
  before_text?: string | null
  from: string | null
  to: string | null
  by: string
  at: string
}

// invented_claim — a sentence the department's own answers do not support; one
// entry in `sides`. figure_conflict — departments disagreeing on one measure;
// two or more entries in `sides`.
export interface DraftFinding {
  id: string
  kind: "invented_claim" | "figure_conflict"
  label: string
  detail: string
  status: "open" | "corrected" | "removed" | "accepted"
  sides: FindingSide[]
  resolution?: FindingResolution | null
}

export interface DraftFindingsResponse {
  success: boolean
  cycle_id: string
  findings: DraftFinding[]
  open_count: number
  // null means the check has never been run for this cycle — not the same as
  // "ran and found nothing".
  checked_at: string | null
  // Set when the PM consented and opened the Report Builder. Non-null means the
  // findings page is a read-only record: no more resolves, no re-running the
  // check. One-way — there is no unlock.
  locked_at: string | null
  locked_by: string | null
}

export interface ResolveFindingPayload {
  action: "edited" | "removed" | "accepted" | "undo"
  session_id?: string
  sentence?: string
}

export interface ReminderPayload {
  user_ids: string[]
  title: string
  message: string
  priority?: "low" | "normal" | "high" | "urgent"
  related_type?: string
  related_id?: string
  action_url?: string
}

export interface EscalationPayload {
  session_id: string
  reason: string
  priority?: string
}

export interface GenerateReportPayload {
  // If session_ids is omitted, the backend includes ALL approved sessions
  session_ids?: string[]
  format?: "markdown" | "html" | "text"
}

// Previous kickoff brief lookup — resolved server-side from the most recent
// OTHER cycle of the same company that has a non-empty brief (highest fiscal
// year, then newest). Used to pre-fill the strategic-brief textarea.
export interface PreviousBriefResponse {
  has_previous: boolean
  kickoff_brief: string | null
  source_cycle_id: string | null
  source_cycle_name: string | null
  source_fiscal_year: number | null
}

// Previous manual sections lookup — pre-fill source for the human-voice
// (manual) sections of the report builder. Company-scoped: resolved from this
// company's most recent prior cycle that had each section filled. `source`
// tells the UI where the content came from and is the only field to branch on.
export type PreviousManualSource =
  | "previous_cycle"
  | "previous_report" // the uploaded previous annual report (chairman, CEO, About only)
  | "company_description"
  | "none"

export interface PreviousManualSection {
  section_code: string
  section_number: number
  title: string
  mode: string // always "manual"
  has_data: boolean
  content: string | null
  source: PreviousManualSource
  source_cycle_id: string | null
  fiscal_year: number | null
}

export interface PreviousManualSectionsResponse {
  success: boolean
  company_id: string
  sections: PreviousManualSection[]
}

// POST /pm/cycles/{id}/sections/{code}/draft — a whole first version of one of
// the human-voice statements (Chairman's Statement, CEO's Review), written from
// this cycle's material.
//
// The endpoint saves nothing. The text comes back for the PM to read, and the
// existing manual-content save is what stores it if they accept it. It is an
// LLM call, so it is only ever sent on an explicit press.
//
// "Not enough material yet" is a legitimate answer here, not a failure: the
// reply carries no content and a plain-language `reason` to show in its place.
export interface StatementDraft {
  // The drafted statement, or null when there wasn't enough to draft from.
  content: string | null
  // Why nothing was drafted, in the server's own words. Null when text came back.
  reason: string | null
  // The subheadings carried over verbatim from the company's previous
  // statement. Empty when they write in unbroken prose, or when there is no
  // previous statement — in both cases the draft has no subheadings either.
  mirroredHeadings: string[]
  // Which of those this year's approved material did not support. The heading
  // is still in `content`; naming it lets the PM chase the department that did
  // not report, or delete it.
  thinHeadings: string[]
}

// Read the draft reply tolerantly. This endpoint is new, so take the statement
// from whichever of the usual keys carries it and the refusal from whichever
// carries the sentence. Anything blank is read as "nothing was drafted", which
// is an answer this endpoint is allowed to give — the caller renders the reason
// rather than an error.
function readStatementDraft(payload: unknown): StatementDraft {
  const body = (payload ?? {}) as Record<string, unknown>
  const section = (body.section ?? {}) as Record<string, unknown>
  const content = firstSentence([
    body.content,
    body.draft,
    body.text,
    section.content,
  ])
  const reason = firstSentence([body.reason, body.message, body.detail])
  return {
    content,
    reason: content ? null : reason,
    mirroredHeadings: stringList(body.mirrored_headings),
    thinHeadings: stringList(body.thin_headings),
  }
}

// A list of non-empty strings, or nothing. Same tolerance as the readers above:
// these two fields only ever ADD a note to the screen, so an unexpected shape
// must read as "no note" rather than throw away the draft beside it.
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is string => typeof item === "string" && item.trim() !== "",
  )
}

function firstSentence(candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim()
  }
  return null
}

// GET /pm/cycles/{id}/sections/{code}/draft-availability — whether there is
// anything to draft this statement FROM, asked before the option is offered.
//
// Cheap and model-free, unlike the draft itself, so it is safe to send when the
// source picker renders. It answers in advance the same question the draft
// endpoint answers by refusing — which is what lets the app stop offering a
// statement it cannot write.
export interface StatementDraftAvailability {
  available: boolean
  // Why not, in the server's own words. Not shown to the PM: the option is
  // simply absent, and a company with nothing to draft from has no reason to be
  // told about a feature that doesn't apply to it yet.
  reason: string | null
}

// Read the availability reply tolerantly, and default to AVAILABLE. Only an
// explicit `false` takes the option away; a reply in a shape we don't recognise
// must never remove a feature, because the draft endpoint still refuses
// gracefully and the cost of being wrong in this direction is one explained
// refusal.
function readDraftAvailability(payload: unknown): StatementDraftAvailability {
  const body = (payload ?? {}) as Record<string, unknown>
  return {
    available: body.available !== false,
    reason: firstSentence([body.reason, body.message, body.detail]),
  }
}

// GET /pm/cycles/{id}/survey-questions — the questionnaire feeding the
// Strategic Brief wizard. Order is stable per cycle (safe to index by
// position for a stepper). `options: null` means a plain free-text question;
// `options: string[]` (up to 6) means chip-select. EVERY string is a real answer
// to render — the generator prompt forbids an "Other" entry and never appended
// one, so nothing may be sliced off the array. The "Other…" box under the options
// is a frontend affordance, not an API value. `source` is informational only
// (template vs AI-generated) — don't group or branch on it.
//
// COUNT AND SHAPE ARE NOT FIXED. Current cycles return 12 questions (9 template
// + 3 generated, server-shuffled), older ones return 10 — never hardcode either.
// Nothing may branch on the `t*`/`g*` id: whether a question is free text is
// `options` being null/empty, and whether it renders as pills or stacked rows is
// the length of its option strings. t7 used to carry options and now doesn't;
// t3/t4 options are now full sentences. Both must keep rendering on old cycles.
export interface SurveyQuestion {
  id: string
  text: string
  // "manual" = typed in by Spark. Those sort just before the catch-all and are
  // always free text — no option pills.
  source: "template" | "generated" | "manual"
  options: string[] | null
  /** Who rejected it — absent while it's in use. The question stays in the
   *  list so the rejection can be traced. */
  rejected_by?: "spark" | "pm" | "client" | null
  rejected_at?: string | null
  /** Who last changed the wording or choices — absent if never edited. */
  edited_by?: "spark" | "pm" | "client" | null
  edited_at?: string | null
}

export interface SurveyQuestionsResponse {
  success: boolean
  cycle_id: string
  total: number
  questions: SurveyQuestion[]
  /** The saved answers, Spark's draft included. Empty for every other role. */
  answers?: GenerateBriefAnswer[]
}

// POST /pm/cycles/{id}/generate-brief — Strategic Brief wizard Step 2.
// One entry per ANSWERED question only (unanswered ones may be omitted — no
// server-side required-count check, that gate is frontend-only). question_id
// must be an id from the survey-questions response; unrecognized ids are
// silently dropped server-side. For a multi-select chip question, join every
// selected option (plus any free text) into one comma-separated string.
export interface GenerateBriefAnswer {
  question_id: string
  answer: string
}

export interface GenerateBriefPayload {
  answers: GenerateBriefAnswer[]
}

// An "area of focus" replaces the old BriefTheme: what was the theme `title` is
// now the marketing `slogan`, and the `keywords` chips are now `sub_slogans`.
// The old `selected` boolean is gone — `role` carries it, with "none" meaning
// not selected.
//
// `summary` is one AI-written sentence describing what the area reflects ("" when
// never generated). It is WRITE-SENSITIVE: save-brief-and-areas-of-focus and
// areas-of-focus/refine overwrite the stored list wholesale and default summary
// to "" server-side, so an area sent without it loses its summary. Always spread
// the existing object (`{ ...area, slogan }`) instead of rebuilding it field by
// field. A manual slogan/sub-slogan edit keeps the old summary — no AI runs on a
// plain save; refine regenerates it.
//
// The shape and the save rule live in lib/areasOfFocus.ts (no imports, so the
// rule can be run directly against its self-check) and are re-exported here so
// callers keep importing everything PM-related from one place.
import type { AreaOfFocus } from "@/lib/areasOfFocus"

/** Batch delivery: one batch on the cycle page's Report batches card. */
export interface BatchSummary {
  batch_no: number
  section_count: number
  written_count: number
  /** pending / changes_requested / approved / revoked; null if never sent. */
  share_status: string | null
  version_no: number | null
  /** Sections this batch sent the client, including ones updated in a later batch since. */
  sent_sections: string[]
}

/** Batch number used for Draft 1's screen (batches start at 1). */
export const DRAFT_ONE = 0

/** The API path of a batch screen, or of Draft 1's screen (same routes underneath). */
function batchPath(cycleId: string, batchNo: number): string {
  if (batchNo === DRAFT_ONE) return `/pm/cycles/${cycleId}/draft-one`
  return `/pm/cycles/${cycleId}/batches/${batchNo}`
}

/** Where the full report (Draft 1) stands. */
export interface FullReportStatus {
  /** waiting: departments still to come; analyze; start: Start Draft 1; draft: started; approved. */
  stage: "waiting" | "analyze" | "start" | "draft" | "approved"
  /** The report's review label, e.g. "v1 · With the client". */
  report_label?: string | null
  /** Empty sections the AI still has to write in Draft 1. */
  to_write?: number
}

export interface BatchesOverview {
  batches: BatchSummary[]
  next_batch_no: number
  can_make_next: boolean
  /** Approved departments; is_new = not used in any written section yet. */
  departments: { code: string; name: string; is_new: boolean }[]
  departments_total: number
  /** The client signed off the areas of focus, so their chosen messages are used. */
  client_chose_messages: boolean
  /** The client sent their concept message choices; Spark hasn't approved them yet. */
  messages_awaiting_approval?: boolean
  /** Sections the client asked to change, waiting for the next batch. */
  client_changes: { batch_no: number; section_code: string; comments: string[] }[]
  full_report?: FullReportStatus | null
}

/** The PM's choices on a batch screen before "Go ahead", kept on the server. */
export interface BatchChoicesInput {
  /** Section codes put in the batch. */
  sections: string[]
  /** Section code → department codes. */
  links: Record<string, string[]>
  /** Section code → writing style. */
  styles: Record<string, WritingStyle>
  /** Batch 1 only: "Draft it for me" section code → where its text comes from. */
  sources?: Record<string, BatchOneSource>
}

/**
 * Batch 1 "Choose source" on a "Draft it for me" section: the AI drafts it,
 * or the PM adds a document later in the Report Builder.
 */
export type BatchOneSource = "draft" | "later"

export interface BatchChoices extends BatchChoicesInput {
  batch_no: number
  /** Departments frozen when the Batch N screen first opened (empty for Batch 1). */
  departments: string[]
  saved_by?: string | null
  saved_at?: string | null
}

export type { AreaRole, AreaOfFocus } from "@/lib/areasOfFocus"
export {
  MIN_SELECTED_AREAS,
  MAX_SELECTED_AREAS,
  roleSelectionSaveable,
} from "@/lib/areasOfFocus"

// Suggested themes are a DIFFERENT cycle column (`suggested_themes`) on a
// different screen, and deliberately stay on the older title/keywords/selected
// shape — the areas-of-focus rename does not apply to them.
export interface SuggestedTheme {
  title: string
  keywords: string[]
  selected?: boolean
}

// A success response with an empty strategic_brief is a SOFT FAILURE (the LLM
// step failed server-side) — treat it like an error, not an empty result.
export interface GenerateBriefResponse {
  success: boolean
  cycle_id: string
  strategic_brief: string
  // Generation returns 5 areas, all with role "none" — the PM picks before
  // anything can be saved.
  areas_of_focus: AreaOfFocus[]
  // NEW — description-based themes, stored server-side on the cycle.
  suggested_themes?: SuggestedTheme[]
}

// POST /pm/cycles/{id}/brief-document — optional supporting doc for the brief.
// One doc per cycle (each upload REPLACES the previous), stored only — no AI,
// no brief returned. generate-brief later reads whatever doc is on the cycle.
export interface BriefDocument {
  document_id: string
  filename: string
  document_purpose?: string
  file_size?: number
  word_count?: number
}

export interface UploadBriefDocumentResponse {
  success: boolean
  cycle_id: string
  documents_uploaded: number
  documents: BriefDocument[]
  message?: string
}

// POST /pm/cycles/{id}/brief/refine and /areas-of-focus/refine — the "Refine with AI"
// assistants. Send the CURRENT on-screen content + a free-text instruction; the
// LLM returns the complete revised version (already saved server-side). If it
// couldn't apply the instruction it returns the input unchanged (still 200).
export interface RefineBriefPayload {
  strategic_brief: string
  instruction: string
}
export interface RefineBriefResponse {
  success: boolean
  cycle_id: string
  strategic_brief: string
}
// Refine deliberately has NO selection validation — the PM can reword slogans
// before choosing a primary. It also preserves the primary pick server-side, so
// never re-apply roles from the response on the client.
export interface RefineAreasOfFocusPayload {
  areas_of_focus: AreaOfFocus[]
  instruction: string
}
export interface RefineAreasOfFocusResponse {
  success: boolean
  cycle_id: string
  areas_of_focus: AreaOfFocus[]
}
// Concept messages — one per area of focus, the brand copy behind each slogan.
// `area_slogan` names the area a message was written from, and `role` marks the
// one that leads. Both are optional: messages stored before those fields shipped
// don't carry them, and a message the PM adds by hand has no area at all. Order
// still backs up `role` (generation returns them primary-area-first) and survives
// because every write sends the whole list.
//
// Every endpoint returns the WHOLE list and every write takes the WHOLE list —
// a partial array overwrites what's stored. generate and refine SAVE their
// result server-side, so don't follow them with a save call.
//
// Generation failures come back as 200 with an EMPTY list, not an error status,
// so callers must check `concept_messages.length` rather than trusting the code.
/** "none" exists only on new 3-messages-per-area cycles (not used in the report). */
export type ConceptRole = "primary" | "secondary" | "none"

export interface ConceptMessage {
  /** A two-word phrase the agent reads off the copy it just wrote — NOT the
   *  area's slogan, which it used to be. Never match it against the areas list;
   *  `area_slogan` is the link. */
  title: string
  /** First-person brand copy, not an explanation: three paragraphs of 100–120
   *  words separated by blank lines. Split on \n\n and render as separate <p>s
   *  — as one block it's a ~350-word wall. Edit it in a textarea. */
  description: string
  /**
   * Exactly one message per cycle is "primary". OPTIONAL — messages written
   * before the field shipped don't carry it, so read it when present and fall
   * back to position when absent; see primaryIndexOf on the concept-messages
   * screen. Position is still written alongside it on every save.
   */
  role?: ConceptRole
  /**
   * The slogan of the area of focus this message was written from. Read-only
   * label — editing it here changes nothing, the areas own their slogans.
   * Absent on messages the PM adds by hand and on pre-existing ones. Preserve
   * it on writes (spread the message) or the link back to the area is lost.
   */
  area_slogan?: string
  /**
   * New cycles only (3 areas x 3 messages): which area, 0-based, this message
   * belongs to, and `role` is then chosen WITHIN that area. Absent on old
   * one-message-per-area cycles, which keep the position link.
   */
  area_index?: number | null
}

export interface ConceptMessagesResponse {
  success: boolean
  cycle_id: string
  concept_messages: ConceptMessage[]
}

export interface RefineConceptMessagesPayload {
  concept_messages: ConceptMessage[]
  instruction: string
}

// POST /pm/cycles/{id}/suggested-themes/refine — the "Refine with AI" assistant
// for the description-based suggested themes. Send the live list + instruction;
// returns the COMPLETE revised set (already saved server-side).
export interface RefineSuggestedThemesPayload {
  suggested_themes: SuggestedTheme[]
  instruction: string
}
export interface RefineSuggestedThemesResponse {
  success: boolean
  cycle_id: string
  suggested_themes: SuggestedTheme[]
}

// PUT /pm/cycles/{id}/save-brief-and-areas-of-focus — persists the PM's MANUAL
// edits (brief text, area add/delete, slogan + sub-slogan edits, role changes).
// Partial: send only the changed field(s). Omitted/null = leave as-is; a present
// value replaces it; empty string/array clears it. `areas_of_focus` must be the
// WHOLE current list, not a patch, and must pass `roleSelectionSaveable` or the
// server answers 422. The response is always the full resulting state.
export interface SaveBriefAndAreasPayload {
  strategic_brief?: string
  areas_of_focus?: AreaOfFocus[]
  // NEW — send the WHOLE suggested_themes list; omitted = left as-is.
  suggested_themes?: SuggestedTheme[]
}
export interface SaveBriefAndAreasResponse {
  success: boolean
  cycle_id: string
  strategic_brief: string
  areas_of_focus: AreaOfFocus[]
  suggested_themes: SuggestedTheme[]
}

// The subset of cycle fields the brief wizard needs to detect a
// previously-generated (persisted) brief on reload, without re-calling the AI.
export interface CycleBriefFields {
  cycle_name?: string
  fiscal_year?: number
  kickoff_brief?: string | null
  areas_of_focus?: AreaOfFocus[] | null
  suggested_themes?: SuggestedTheme[] | null
  questions_deadline?: string | null
  delivery_mode?: string | null
}

// PM kickoff brief — submitted after cycle is active
export interface KickoffBriefPayload {
  cycle_id: string
  strategic_brief: string
  additional_context?: string
  // Optional — backend default is 12, accepted range 5-20
  num_questions?: number
  /** spark_internal ONLY: kick off while the areas of focus are still with the
   *  client. The backend 403s any other role that sends it. */
  continue_without_client?: boolean
  /** spark_internal on a Spark cycle ONLY: how department questions are
   *  written. Anything but "short" otherwise gets a 403. Default "short". */
  question_style?: QuestionStyle
}

// PM-access cycle + session list shapes (real backend endpoints)
export interface PMCycleListItem {
  cycle_id: string
  cycle_name: string
  fiscal_year: number
  status: string
  submission_deadline?: string
  // Last-modified timestamp from CycleResponse/TimestampMixin — drives the "Last Modified" sort.
  updated_at?: string
  // Fields GET /pm/cycles already returns per cycle — optional + null-guarded
  // everywhere they're read so a partial backend rollout degrades to 0/undercounts
  // instead of crashing. See usePMDashboard, which derives the dashboard from
  // these instead of fetching every cycle's session list separately.
  total_departments?: number
  submitted_count?: number
  /** Average department progress_percentage across the cycle. */
  progress?: number
  /** Counts of the cycle's department sessions, keyed by SessionStatus. Missing keys = 0. */
  status_counts?: Partial<Record<SessionStatus, number>>
}

export interface PMCycleSession {
  session_id: string
  department_id: string
  department_name: string
  department_code: string
  user_id: string
  user_name: string
  status: SessionStatus
  progress_percentage: number
  submitted_at: string | null
}

/** The PM's edits to a whole report (Edit report / Edit Arabic): the summary and each text section. */
export interface ArabicEditBody {
  executive_summary: string
  sections: { section_code: string; content: string }[]
}

export const pmApi = {
  /**
   * Fetch PM cycle dashboard directly from the backend.
   * The previous departments:[] backend bug has been fixed — we now get full
   * cycle metadata + per-status stats + an array of department session summaries
   * straight from GET /pm/dashboard/{cycle_id}.
   */
  cycleDashboard: async (cycleId: string) => {
    const { data } = await apiClient.get(`/pm/dashboard/${cycleId}`)
    return data
  },

  // Fetch the previous kickoff brief to pre-fill the strategic-brief field.
  // Tenant- and ownership-scoped server-side: a PM only ever gets a brief from
  // their own company's cycles. has_previous=false (first cycle) is normal.
  previousBrief: async (cycleId: string): Promise<PreviousBriefResponse> => {
    const { data } = await apiClient.get<PreviousBriefResponse>(
      `/pm/cycles/${cycleId}/previous-brief`,
    )
    return data
  },

  // Fetch the company's previous manual-section content to pre-fill the
  // human-voice sections in the report builder. Company-scoped: the companyId
  // comes from the authenticated user (/auth/me). A PM may only pass their own
  // companyId (403 otherwise); admins may pass any. Read-only suggestions — the
  // PM still edits and saves each section via saveManualContent.
  //
  // contentLanguage is the language of the report being created (the cycle's
  // content_language). The backend returns only previous content authored in
  // cycles of that language — an English report is never pre-filled with Arabic
  // content (and vice versa). Must be exactly "english"/"arabic" (the enum);
  // anything else → 422. Omitting it falls back to latest content of any
  // language, so always send it. When the company has no previous content in the
  // requested language, sections come back with has_data:false / source:"none"
  // (the about_company fallback to the company description is language-neutral).
  previousManualSections: async (
    companyId: string,
    contentLanguage?: ContentLanguage,
  ): Promise<PreviousManualSectionsResponse> => {
    const { data } = await apiClient.get<PreviousManualSectionsResponse>(
      `/pm/companies/${companyId}/manual-sections/previous`,
      contentLanguage
        ? { params: { content_language: contentLanguage } }
        : undefined,
    )
    return data
  },

  // Draft a whole human-voice statement. Costs an LLM call server-side and
  // stores nothing, so it is sent only when the PM presses the button — never
  // on mount. Long timeout, same order as generateSection.
  draftStatement: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<StatementDraft> => {
    const { data } = await apiClient.post<unknown>(
      `/pm/cycles/${cycleId}/sections/${sectionCode}/draft`,
      undefined,
      { timeout: 120000 },
    )
    return readStatementDraft(data)
  },

  // Ask whether a draft is possible before offering it. No model call and no
  // write, so — unlike draftStatement — this may be sent on render. Read
  // tolerantly: anything other than an explicit `available: false` leaves the
  // option in place.
  draftAvailability: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<StatementDraftAvailability> => {
    const { data } = await apiClient.get<unknown>(
      `/pm/cycles/${cycleId}/sections/${sectionCode}/draft-availability`,
    )
    return readDraftAvailability(data)
  },

  // Fetch the questionnaire that drives the Strategic Brief wizard's Step 1.
  // 403 → PM doesn't own this cycle; 404 → cycle not found (also returned for
  // cross-tenant access — treat both the same as "not found"). 200 with
  // total:0 means the question set hasn't been generated yet (not an error).
  getSurveyQuestions: async (cycleId: string): Promise<SurveyQuestionsResponse> => {
    const { data } = await apiClient.get<SurveyQuestionsResponse>(
      `/pm/cycles/${cycleId}/survey-questions`,
    )
    return data
  },

  // Spark only: the answers so far, while it answers without the client.
  // Replaces the saved draft. 409 once the client has the questionnaire or the
  // brief exists.
  saveDraftAnswers: async (cycleId: string, answers: GenerateBriefAnswer[]): Promise<void> => {
    await apiClient.put(`/pm/cycles/${cycleId}/draft-answers`, { answers })
  },

  // Try again: write the strategic questions of a cycle that has none (the AI
  // failed at cycle creation; there are no fallback questions). 409 once the
  // cycle has questions, so it never replaces a set someone worked on.
  generateSurveyQuestions: async (cycleId: string): Promise<SurveyQuestionsResponse> => {
    const { data } = await apiClient.post<SurveyQuestionsResponse>(
      `/pm/cycles/${cycleId}/survey-questions/generate`,
      {},
      { timeout: 180000 },
    )
    return data
  },

  // Replace the whole question set — how Spark's own questions are added and
  // removed. 409 while the client holds the link: they are answering the list
  // as it was sent.
  // PUT /pm/cycles/{id}/questions/{qid}/rejection — reject one question, or
  // bring it back, recording who. Changes one question's flags, never which
  // questions exist, so it is allowed after the questionnaire has been shared.
  setQuestionRejection: async (
    cycleId: string,
    questionId: string,
    rejected: boolean,
  ): Promise<SurveyQuestionsResponse> => {
    const { data } = await apiClient.put<SurveyQuestionsResponse>(
      `/pm/cycles/${cycleId}/questions/${encodeURIComponent(questionId)}/rejection`,
      { rejected },
    )
    return data
  },

  // PUT /pm/cycles/{id}/questions — change one or more questions' wording and
  // choices in one write (Spark sends all open edits; other roles one per
  // Save). Any question, the AI's and the template's too. Allowed between
  // rounds; 409 while the client holds the link, once the brief exists, or if
  // a question is rejected — then none are saved. Empty or null options make
  // it free-text.
  // Spark's one Save also carries rejections (reject / bring back) and new
  // questions; all are applied together, and if anything is refused nothing
  // is saved. New questions get their id from the server and are refused
  // (409) once the questionnaire has been sent to the client.
  editQuestions: async (
    cycleId: string,
    edits: { id: string; text: string; options: string[] | null }[],
    rejections: { id: string; rejected: boolean }[] = [],
    added: { text: string; options: string[] | null }[] = [],
  ): Promise<SurveyQuestionsResponse> => {
    const { data } = await apiClient.put<SurveyQuestionsResponse>(
      `/pm/cycles/${cycleId}/questions`,
      { edits, rejections, added },
    )
    return data
  },

  saveSurveyQuestions: async (
    cycleId: string,
    questions: SurveyQuestion[],
  ): Promise<SurveyQuestionsResponse> => {
    const { data } = await apiClient.put<SurveyQuestionsResponse>(
      `/pm/cycles/${cycleId}/survey-questions`,
      { questions },
    )
    return data
  },

  // Strategic Brief wizard Step 2 — one synchronous call, no job id/polling.
  // 2-3 sequential LLM calls server-side with no output token cap, so this can
  // run well past the "typical" case — generous timeout to match the other
  // multi-LLM-call endpoints in this file (buildPlan, assembleReport, etc.).
  generateBrief: async (
    cycleId: string,
    payload: GenerateBriefPayload,
  ): Promise<GenerateBriefResponse> => {
    const { data } = await apiClient.post<GenerateBriefResponse>(
      `/pm/cycles/${cycleId}/generate-brief`,
      payload,
      { timeout: 120000 },
    )
    return data
  },

  // Persist manual (non-AI) edits to the brief/areas of focus. Partial payload;
  // the response is the full resulting state. Fast DB write, no AI. Sending an
  // `areas_of_focus` list that fails `roleSelectionSaveable` returns 422.
  saveBriefAndAreas: async (
    cycleId: string,
    payload: SaveBriefAndAreasPayload,
  ): Promise<SaveBriefAndAreasResponse> => {
    const { data } = await apiClient.put<SaveBriefAndAreasResponse>(
      `/pm/cycles/${cycleId}/save-brief-and-areas-of-focus`,
      payload,
    )
    return data
  },

  // "Refine with AI" — Strategic Brief. Send the live textarea content + a
  // free-text instruction; returns the complete revised brief (already saved).
  refineBrief: async (
    cycleId: string,
    payload: RefineBriefPayload,
  ): Promise<RefineBriefResponse> => {
    const { data } = await apiClient.post<RefineBriefResponse>(
      `/pm/cycles/${cycleId}/brief/refine`,
      payload,
      { timeout: 60000 },
    )
    return data
  },

  // "Refine with AI" — Areas of Focus. Send the live list + instruction; returns
  // the COMPLETE revised set (may add/remove/reword) — overwrite the whole list.
  // No selection validation here by design, and the server keeps the existing
  // primary pick, so the response's roles are authoritative.
  refineAreasOfFocus: async (
    cycleId: string,
    payload: RefineAreasOfFocusPayload,
  ): Promise<RefineAreasOfFocusResponse> => {
    const { data } = await apiClient.post<RefineAreasOfFocusResponse>(
      `/pm/cycles/${cycleId}/areas-of-focus/refine`,
      payload,
      { timeout: 60000 },
    )
    return data
  },

  // ── Concept messages ──────────────────────────────────────────────────────
  // Read whatever is stored. Empty list = not generated yet.
  getConceptMessages: async (cycleId: string): Promise<ConceptMessagesResponse> => {
    const { data } = await apiClient.get<ConceptMessagesResponse>(
      `/pm/cycles/${cycleId}/concept-messages`,
    )
    return data
  },

  // Write one message per area of focus, from the areas already on the cycle.
  // No request body. Slow (LLM) and ALREADY SAVED on return.
  generateConceptMessages: async (cycleId: string): Promise<ConceptMessagesResponse> => {
    const { data } = await apiClient.post<ConceptMessagesResponse>(
      `/pm/cycles/${cycleId}/concept-messages/generate`,
      undefined,
      { timeout: 120000 },
    )
    return data
  },

  // "Refine with AI" — concept messages. Send the live list + instruction;
  // returns the COMPLETE revised set, already saved server-side.
  refineConceptMessages: async (
    cycleId: string,
    payload: RefineConceptMessagesPayload,
  ): Promise<ConceptMessagesResponse> => {
    const { data } = await apiClient.post<ConceptMessagesResponse>(
      `/pm/cycles/${cycleId}/concept-messages/refine`,
      payload,
      { timeout: 120000 },
    )
    return data
  },

  // Persist manual edits. Send the WHOLE list — this replaces what's stored.
  saveConceptMessages: async (
    cycleId: string,
    concept_messages: ConceptMessage[],
  ): Promise<ConceptMessagesResponse> => {
    const { data } = await apiClient.put<ConceptMessagesResponse>(
      `/pm/cycles/${cycleId}/concept-messages`,
      { concept_messages },
    )
    return data
  },

  // "Refine with AI" — Suggested (description-based) themes. Send the live list
  // + instruction; returns the COMPLETE revised set (already saved server-side).
  refineSuggestedThemes: async (
    cycleId: string,
    payload: RefineSuggestedThemesPayload,
  ): Promise<RefineSuggestedThemesResponse> => {
    const { data } = await apiClient.post<RefineSuggestedThemesResponse>(
      `/pm/cycles/${cycleId}/suggested-themes/refine`,
      payload,
      { timeout: 60000 },
    )
    return data
  },

  // Upload an optional supporting document for the strategic brief. Multipart,
  // field name MUST be "file". Content-Type is deleted so axios sets the
  // multipart boundary itself. Replaces any prior brief doc on the cycle.
  uploadBriefDocument: async (
    cycleId: string,
    file: File,
  ): Promise<UploadBriefDocumentResponse> => {
    const form = new FormData()
    form.append("file", file)
    const { data } = await apiClient.post<UploadBriefDocumentResponse>(
      `/pm/cycles/${cycleId}/brief-document`,
      form,
      { headers: { "Content-Type": undefined }, timeout: 120000 },
    )
    return data
  },

  // Submit a text-based kickoff brief to generate AI questions for all sessions.
  // This runs an AI question-generation pipeline for every department, so it needs
  // a long timeout — the 30s client default would abort mid-generation and tempt
  // the PM to resubmit, firing a DUPLICATE kickoff.
  submitKickoff: async (payload: KickoffBriefPayload): Promise<KickoffBriefResponse> => {
    const { data } = await apiClient.post<KickoffBriefResponse>("/pm/kickoff", payload, {
      timeout: 180000, // 3 min — AI generates questions for every department
    })
    return data
  },

  // Generate questions for ONE department an admin added after kickoff. Same AI
  // steps as kickoff for one department (documents summary + questions), so it
  // gets kickoff's long timeout rather than the 30 s default.
  generateDepartmentQuestions: async (
    cycleId: string,
    sessionId: string,
  ): Promise<{ session_id: string; questions_generated: number }> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/sessions/${sessionId}/generate-questions`,
      {},
      { timeout: 180000 },
    )
    return data
  },

  // Upload a document as the kickoff brief (alternative to text)
  // The backend requires strategic_brief even when uploading a doc (used as a summary/context hint).
  // Field name MUST be "files" — the FastAPI handler is typed `files: List[UploadFile]`.
  uploadKickoffDoc: async (
    file: File,
    cycleId: string,
    strategicBrief?: string,
    numQuestions?: number,
    questionStyle?: QuestionStyle,
  ): Promise<KickoffBriefResponse> => {
    const formData = new FormData()
    formData.append("files", file)
    formData.append("cycle_id", cycleId)
    formData.append("strategic_brief", strategicBrief || "Please refer to the attached document for strategic context.")
    if (typeof numQuestions === "number") {
      formData.append("num_questions", String(numQuestions))
    }
    if (questionStyle) {
      formData.append("question_style", questionStyle)
    }
    // Must delete the instance-level "Content-Type: application/json" default so axios can
    // auto-set "multipart/form-data; boundary=..." from the FormData object.
    const { data } = await apiClient.post<KickoffBriefResponse>("/pm/kickoff/upload", formData, {
      headers: { "Content-Type": undefined },
      timeout: 180000, // 3 min — backend extracts + vectorises the doc AND generates questions
    })
    return data
  },

  // GET /pm/cycles — the cycles assigned to this PM.
  // The cycle id field name varies by backend shape (cycle_id vs id / _id),
  // so normalise it to a guaranteed `cycle_id` for downstream callers.
  getCycles: async (): Promise<{ success: boolean; cycles: PMCycleListItem[]; total: number }> => {
    const { data } = await apiClient.get("/pm/cycles")
    const raw = (data?.cycles ?? []) as Array<Record<string, unknown>>
    const cycles: PMCycleListItem[] = raw.map((c) => ({
      ...(c as unknown as PMCycleListItem),
      cycle_id: (c.cycle_id ?? c.id ?? c._id) as string,
    }))
    return { success: data?.success ?? true, cycles, total: data?.total ?? cycles.length }
  },

  /**
   * Fetch a session's full Q&A detail as PM. GET /pm/sessions/{id} is the
   * PM-access endpoint — it works for sessions owned by department users
   * (the /department/sessions/{id} endpoint rejects non-owners).
   */
  getSession: async (sessionId: string): Promise<{ success: boolean; session: Session }> => {
    const { data } = await apiClient.get(`/pm/sessions/${sessionId}`)
    return data
  },

  /** Every department of a cycle, with its question and answer counts. */
  cycleSessions: async (cycleId: string): Promise<{ sessions: CycleSession[]; total: number }> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/sessions`)
    return data
  },

  sendBulkReminders: async (payload: ReminderPayload) => {
    const { data } = await apiClient.post("/pm/reminders", payload)
    return data
  },

  createEscalation: async (payload: EscalationPayload) => {
    const { data } = await apiClient.post("/pm/escalations", payload)
    return data
  },

  getEscalations: async (cycleId: string) => {
    const { data } = await apiClient.get(`/pm/escalations/${cycleId}`)
    return data
  },

  generateReport: async (cycleId: string, payload: GenerateReportPayload) => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/generate-report`,
      payload
    )
    return data
  },

  // Get a generated report's full content by id (GET /pm/reports/{report_id}).
  getReport: async (reportId: string) => {
    const { data } = await apiClient.get(`/pm/reports/${reportId}`)
    return data
  },

  // Download a previously generated report as a .docx file.
  // `reportId` comes from the generate-report response.
  downloadReportDocx: async (reportId: string): Promise<Blob> => {
    const { data } = await apiClient.get(`/pm/reports/${reportId}/download`, {
      responseType: "blob",
    })
    return data
  },

  // Set or clear the questions deadline for a cycle.
  // Pass null to clear. Returns the updated cycle + notified_count.
  setQuestionsDeadline: async (
    cycleId: string,
    deadline: string | null,
  ): Promise<{ message: string; cycle_id: string; questions_deadline: string | null; notified_count: number }> => {
    const { data } = await apiClient.put(`/pm/cycles/${cycleId}/questions-deadline`, {
      questions_deadline: deadline,
    })
    return data
  },

  // Batch delivery (spark_internal only): how the report is built.
  // Refused (409) once a Batch 1 section has text.
  setDeliveryMode: async (cycleId: string, mode: DeliveryMode): Promise<DeliveryMode> => {
    const { data } = await apiClient.put<{ delivery_mode: DeliveryMode }>(
      `/pm/cycles/${cycleId}/delivery-mode`,
      { mode },
    )
    return data.delivery_mode
  },

  // Batch delivery (spark_internal only): the whole Batch 1 list, each with
  // its writing style. Sections left out are taken out of Batch 1.
  setBatchOne: async (
    cycleId: string,
    // No writing style for the "Draft it for me" sections; they send a source instead.
    sections: { section_code: string; writing_style?: WritingStyle; source?: BatchOneSource }[],
  ): Promise<string[]> => {
    const { data } = await apiClient.put<{ section_codes: string[] }>(
      `/pm/cycles/${cycleId}/batches/1/sections`,
      { sections },
    )
    return data.section_codes
  },

  /** Batch delivery: draft and save a Batch 1 Chairman's Statement, CEO's Review or About the Company. */
  // Batch delivery: suggested themes made from the brief and concept messages
  // (Spark only). Returns the cycle's themes unchanged when it already has some.
  makeBatchOneThemes: async (cycleId: string): Promise<SuggestedTheme[]> => {
    const { data } = await apiClient.post<{ suggested_themes: SuggestedTheme[] }>(
      `/pm/cycles/${cycleId}/batches/1/themes`,
      undefined,
      { timeout: 120000 },
    )
    return data.suggested_themes
  },

  /** Batch 1: what each "Drafted for you" section starts from (last year's text). */
  batchOneBaseTexts: async (cycleId: string): Promise<BaseTextStatus[]> => {
    const { data } = await apiClient.get<{ success: boolean; sections: BaseTextStatus[] }>(
      `/pm/cycles/${cycleId}/batches/1/base-texts`,
    )
    return data.sections
  },

  /** Batch 1: upload last year's text (Word or .txt) for one "Drafted for you" section. */
  uploadBaseText: async (cycleId: string, sectionCode: string, file: File): Promise<BaseTextStatus> => {
    const formData = new FormData()
    formData.append("file", file)
    const { data } = await apiClient.post<BaseTextStatus>(
      `/pm/cycles/${cycleId}/batches/1/base-texts/${encodeURIComponent(sectionCode)}`,
      formData,
      { headers: { "Content-Type": undefined }, timeout: 120000 },
    )
    return data
  },

  /** Batch 1: remove the uploaded last-year file of one section. */
  removeBaseText: async (cycleId: string, sectionCode: string): Promise<BaseTextStatus> => {
    const { data } = await apiClient.delete<BaseTextStatus>(
      `/pm/cycles/${cycleId}/batches/1/base-texts/${encodeURIComponent(sectionCode)}`,
    )
    return data
  },

  writeBatchOneStatement: async (cycleId: string, sectionCode: string): Promise<void> => {
    await apiClient.post(
      `/pm/cycles/${cycleId}/batches/1/statements/${encodeURIComponent(sectionCode)}`,
      undefined,
      { timeout: 120000 },
    )
  },

  /** Batch delivery: where each batch stands and whether the next can be made. */
  /** Batch delivery: start Draft 1, the full report. Departments can't be added after it. */
  startDraftOne: async (cycleId: string): Promise<void> => {
    await apiClient.post(`/pm/cycles/${cycleId}/draft-one/start`)
  },

  getBatches: async (cycleId: string): Promise<BatchesOverview> => {
    const { data } = await apiClient.get<BatchesOverview>(`/pm/cycles/${cycleId}/batches`)
    return data
  },

  /** Batch 2+: the AI's suggested sections for each newly approved department. Nothing is saved. */
  /**
   * Batch 2+: start the batch screen. The first call freezes the approved
   * departments and saves the AI's links; later calls return the saved choices.
   */
  startBatchChoices: async (cycleId: string, batchNo: number): Promise<BatchChoices> => {
    const { data } = await apiClient.post<{ choices: BatchChoices }>(
      `${batchPath(cycleId, batchNo)}/links`,
      undefined,
      { timeout: 120000 },
    )
    return data.choices
  },

  /** The saved choices of a batch screen, or null. */
  getBatchChoices: async (cycleId: string, batchNo: number): Promise<BatchChoices | null> => {
    const { data } = await apiClient.get<{ choices: BatchChoices | null }>(
      `${batchPath(cycleId, batchNo)}/choices`,
    )
    return data.choices
  },

  /** Auto-save the choices of a batch screen. */
  saveBatchChoices: async (
    cycleId: string,
    batchNo: number,
    choices: BatchChoicesInput,
  ): Promise<BatchChoices> => {
    const { data } = await apiClient.put<{ choices: BatchChoices }>(
      `${batchPath(cycleId, batchNo)}/choices`,
      choices,
    )
    return data.choices
  },

  /** Batch 2+: the new sections of the batch, each with its style and departments. */
  setBatch: async (
    cycleId: string,
    batchNo: number,
    // Style and departments only for sections the AI writes; the PM fills the rest.
    sections: { section_code: string; writing_style?: WritingStyle; departments?: string[] }[],
  ): Promise<string[]> => {
    const { data } = await apiClient.put<{ section_codes: string[] }>(
      `${batchPath(cycleId, batchNo)}/sections`,
      { sections },
    )
    return data.section_codes
  },

  /** Batch 2+: move an earlier section into the batch and merge in the new departments' data. */
  updateIntoBatch: async (
    cycleId: string,
    batchNo: number,
    sectionCode: string,
    departments: string[],
  ): Promise<void> => {
    await apiClient.post(
      `/pm/cycles/${cycleId}/batches/${batchNo}/sections/${encodeURIComponent(sectionCode)}/update`,
      { departments },
      { timeout: 120000 },
    )
  },

  // Whether a cycle is ready to enter the Report Builder.
  buildReadiness: async (cycleId: string): Promise<BuildReadiness> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/build-readiness`)
    return data
  },

  // Pre-build draft checks. Runs the AI checks across every approved department
  // draft — one call per department for unsupported claims, plus one across all
  // of them for figures that disagree. Slow by nature (it is N+1 model calls run
  // concurrently server-side), so the caller shows a pending state.
  // Up to 3 minutes: the check reads any missing facts and runs one AI call
  // per department, and took ~57 s on a 3-department test cycle. The 30 s
  // default gave up while the server finished, and the PM landed on "Not
  // analyzed yet" with the result already saved.
  checkDrafts: async (cycleId: string): Promise<DraftFindingsResponse> => {
    const { data } = await apiClient.post(`/pm/cycles/${cycleId}/check-drafts`, undefined, {
      timeout: 180_000,
    })
    return data
  },

  // The stored findings from the last check — does NOT re-run it.
  // checked_at is null when the PM has never run the check, which is what
  // distinguishes "nothing wrong" from "not looked yet".
  draftFindings: async (cycleId: string): Promise<DraftFindingsResponse> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/draft-findings`)
    return data
  },

  // Record the PM's consent and close the findings. One-way, and the server
  // refuses if any finding is still open.
  lockDraftFindings: async (cycleId: string): Promise<DraftFindingsResponse> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/draft-findings/lock`,
    )
    return data
  },

  // What each approved department stated, read from its answers. Read-only and
  // cheap - it never triggers extraction.
  departmentClaims: async (cycleId: string): Promise<DepartmentClaimsResponse> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/department-claims`)
    return data
  },

  // Fill in claims for any approved department missing them. The fallback when
  // the background extraction at approval failed. One model call per missing
  // department, so it is slow - callers show a pending state.
  extractDepartmentClaims: async (cycleId: string): Promise<DepartmentClaimsResponse> => {
    const { data } = await apiClient.post(`/pm/cycles/${cycleId}/department-claims/extract`)
    return data
  },

  // Spark only. Each returns every department's facts, like departmentClaims.
  addDepartmentClaim: async (
    sessionId: string,
    input: DepartmentClaimInput,
  ): Promise<DepartmentClaimsResponse> => {
    const { data } = await apiClient.post(`/pm/sessions/${sessionId}/claims`, input)
    return data
  },
  updateDepartmentClaim: async (
    sessionId: string,
    claimId: string,
    input: DepartmentClaimInput,
  ): Promise<DepartmentClaimsResponse> => {
    const { data } = await apiClient.put(`/pm/sessions/${sessionId}/claims/${claimId}`, input)
    return data
  },
  removeDepartmentClaim: async (
    sessionId: string,
    claimId: string,
  ): Promise<DepartmentClaimsResponse> => {
    const { data } = await apiClient.delete(`/pm/sessions/${sessionId}/claims/${claimId}`)
    return data
  },

  // Resolve one finding. action "edited" rewrites the sentence inside that
  // department's approved submission and requires `sentence`; "removed" deletes
  // it; "accepted" changes no text. session_id picks which department's sentence
  // to act on and is required for edited/removed on a figure_conflict.
  resolveFinding: async (
    cycleId: string,
    findingId: string,
    payload: ResolveFindingPayload,
  ): Promise<DraftFindingsResponse> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/draft-findings/${findingId}/resolve`,
      payload,
    )
    return data
  },

  // Resolved report sections for a cycle (PM-access).
  getCycleSections: async (cycleId: string): Promise<CycleReportSection[]> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/sections`)
    return data.sections
  },

  // Attach-mode: upload the source document for a single section.
  // Same multipart pattern as department.uploadDocument — "Content-Type": undefined so axios
  // sets the multipart boundary, and 120s timeout because the backend extracts + chunks the file.
  // `translate`: the PM agreed to have a file in the other language translated
  // into the cycle's. The file is attached without its text; call
  // startSectionTranslation next. Without it the upload behaves as always.
  attachUpload: async (
    cycleId: string,
    sectionCode: string,
    file: File,
    translate = false,
  ): Promise<CycleReportSection> => {
    const formData = new FormData()
    formData.append("file", file)
    const query = translate ? "?translate=true" : ""
    const { data } = await apiClient.post<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/attachment${query}`,
      formData,
      { headers: { "Content-Type": undefined }, timeout: 120000 },
    )
    return data.section
  },

  // Extract-mode: override the AI-extracted text. The source document stays
  // attached — only the content body is updated. Pass "" to clear it.
  setExtractContent: async (
    cycleId: string,
    sectionCode: string,
    content: string,
    typedByPm = false,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.put<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/extract-content`,
      // typed_by_pm: figures new in the text are then not flagged as unsourced.
      { content, typed_by_pm: typedByPm },
    )
    return data.section
  },

  removeAttachment: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.delete<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/attachment`,
    )
    return data.section
  },

  // Stage 7a — generate the narrative for a section via the LLM.
  // Returns the updated section with content + status:"drafting".
  // Long timeout because the LLM call typically runs 10–40s.
  generateSection: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.post<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/generate`,
      undefined,
      { timeout: 120000 },
    )
    return data.section
  },

  // Analyze-mode: trigger (or re-trigger) the analyze agent for a section.
  // The backend reads feeder department digests and writes structured Markdown
  // findings into section.content. Long timeout — LLM call over N digests.
  runAnalysis: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.post<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/analyze`,
      undefined,
      { timeout: 120000 },
    )
    return data.section
  },

  // Analyze-mode: override or clear the AI findings. Pass "" or null to clear
  // (backend stores as null). Mirrors the existing extract-content endpoint.
  setAnalyzeContent: async (
    cycleId: string,
    sectionCode: string,
    content: string | null,
    typedByPm = false,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.put<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/analyze-content`,
      // typed_by_pm: figures new in the text are then not flagged as unsourced.
      { content, typed_by_pm: typedByPm },
    )
    return data.section
  },

  // Hand-edit an AI-written section's body as raw Markdown (generate and
  // analyze). The server normalises any `#`/`##` heading inside the body down
  // to `###`, so the content that comes back can differ from what was sent —
  // callers must render the echoed section, not their local draft. Returns 409
  // when the section is locked.
  saveContent: async (
    cycleId: string,
    sectionCode: string,
    content: string,
    typedByPm = false,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.put<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/content`,
      // typed_by_pm: figures new in the text are then not flagged as unsourced.
      { content, typed_by_pm: typedByPm },
    )
    return data.section
  },

  // Stage 7b — refine an existing draft with a natural-language instruction.
  // Backend takes the current section + the instruction, runs an LLM pass, and
  // returns the wholly-rewritten section. Stateless on the backend: each call
  // stands alone (no transcript), so the latest content IS the persisted state.
  // Up to 3 sections that could cover something the validation found nothing
  // covering. Empty when none fits - the PM can still pick any section.
  suggestSections: async (cycleId: string, text: string): Promise<SectionSuggestion[]> => {
    const { data } = await apiClient.post<{ suggestions: SectionSuggestion[] }>(
      `/pm/cycles/${cycleId}/validation/suggest-sections`,
      { text },
      { timeout: 60000 },
    )
    return data.suggestions
  },

  // Ignore validation findings (ignored=true), or undo that (false). Several
  // keys go in one save.
  // 120 s, not the default 30: a save takes a few seconds, but a backend busy
  // with an assemble or a validation can make it wait well past 30 s.
  ignoreFindings: async (cycleId: string, keys: string[], ignored: boolean): Promise<void> => {
    await apiClient.put(
      `/pm/cycles/${cycleId}/validation/ignore`,
      { keys, ignored },
      { timeout: 120000 },
    )
  },

  // Undo the latest `steps` changes to a section since the validation. Returns
  // how many changes are still to undo there.
  undoSectionChange: async (
    cycleId: string,
    sectionCode: string,
    steps = 1,
  ): Promise<number> => {
    const { data } = await apiClient.post<{ section_code: string; remaining: number }>(
      `/pm/cycles/${cycleId}/validation/undo-change`,
      { section_code: sectionCode, steps },
    )
    return data.remaining
  },

  // A section's kept changes since the validation, newest first, each with the
  // text from just before it.
  /** The section's kept changes (newest first) and its text as it is now. */
  getUndoHistory: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<{ changes: UndoHistoryEntry[]; current_text: string }> => {
    const { data } = await apiClient.get<{
      section_code: string
      changes: UndoHistoryEntry[]
      current_text: string
    }>(`/pm/cycles/${cycleId}/validation/undo-history/${sectionCode}`)
    return { changes: data.changes, current_text: data.current_text ?? "" }
  },

  chooseSection: async (cycleId: string, text: string, sectionCode: string): Promise<void> => {
    await apiClient.put(`/pm/cycles/${cycleId}/validation/chosen-section`, {
      text,
      section_code: sectionCode,
    })
  },

  refineSection: async (
    cycleId: string,
    sectionCode: string,
    instruction: string,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.post<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/refine`,
      { instruction },
      { timeout: 120000 },
    )
    return data.section
  },

  // Manual sections (ai_allowed = false): the PM types content directly. No
  // LLM, no department source. Saves overwrite the previous body.
  saveManualContent: async (
    cycleId: string,
    sectionCode: string,
    content: string,
    typedByPm = false,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.put<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/manual-content`,
      // typed_by_pm: figures new in the text are then not flagged as unsourced.
      { content, typed_by_pm: typedByPm },
    )
    return data.section
  },

  // ───── Stage 6 — Plan Review ─────────────────────────────────────────
  // Backend responses may wrap as { plan: {...} } / { sections: [...] } /
  // { available: [...] } or return the value directly. Tolerate both.

  getPlan: async (cycleId: string): Promise<PlanResponse> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/plan`)
    return data.plan ?? data
  },

  // Builds the plan once. Idempotent — a cycle that already has a plan gets the
  // stored one back, untouched.
  buildPlan: async (cycleId: string): Promise<PlanResponse> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/plan`,
      undefined,
      { timeout: 180000 }, // two LLM passes — generous timeout
    )
    return data.plan ?? data
  },

  updatePlan: async (
    cycleId: string,
    payload: { headline?: string | null; themes?: ReportTheme[] },
  ): Promise<PlanResponse> => {
    const { data } = await apiClient.patch(`/pm/cycles/${cycleId}/plan`, payload)
    return data.plan ?? data
  },

  // One-way lock that freezes the plan blueprint. No request body, no unlock.
  // Returns the full plan with `sections_locked: true`.
  lockPlan: async (cycleId: string): Promise<PlanResponse> => {
    const { data } = await apiClient.post(`/pm/cycles/${cycleId}/plan/lock`)
    return data.plan ?? data
  },

  // Sign-off state of the cycle's annual report. Reads the shared `reports` row,
  // so a Communication Hub reviewer's approval lands here too. `report_id` is
  // what <ReportHubPanel> needs, and is null until the report is assembled.
  getApproval: async (cycleId: string): Promise<ReportApproval> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/approval`)
    return data
  },

  // Also carries the section's writing style when given, so Start Building
  // saves feeders and style in one request. Omitted = style left unchanged.
  setFeeders: async (
    cycleId: string,
    sectionCode: string,
    departmentCodes: string[],
    writingStyle?: WritingStyle,
  ): Promise<PlanResponse> => {
    const { data } = await apiClient.put(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/feeders`,
      {
        departments: departmentCodes,
        ...(writingStyle ? { writing_style: writingStyle } : {}),
      },
      // An analyze section re-runs its analysis on this call; and Start
      // Building saves many sections at once on a server that is often slow.
      { timeout: 120_000 },
    )
    return data.plan ?? data
  },

  // Switch a section's source type. generate → extract clears feeders + content;
  // extract → generate deletes the document, content, and feeders. Returns the
  // updated section (its `mode` is the single source of truth afterwards).
  setSourceMode: async (
    cycleId: string,
    sectionCode: string,
    mode: SectionMode,
  ): Promise<CycleReportSection> => {
    const { data } = await apiClient.put<{ success: boolean; section: CycleReportSection }>(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/source-mode`,
      { mode },
      // Start Building saves many of these at once; 30 s timed one out.
      { timeout: 120_000 },
    )
    return data.section
  },

  reorderSections: async (
    cycleId: string,
    orderedSectionCodes: string[],
  ): Promise<CycleReportSection[]> => {
    const { data } = await apiClient.put(`/pm/cycles/${cycleId}/sections/order`, {
      ordered_codes: orderedSectionCodes,
    })
    return data.sections ?? data
  },

  addOptionalSection: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<CycleReportSection[]> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/sections/optional`,
      { section_code: sectionCode },
    )
    return data.sections ?? data
  },

  // A PM-authored section that isn't in the catalogue. `mode` picks the source:
  // "generate" writes it from `feeders` (the departments; may be empty, the card
  // then flags "Needs a source"), "extract" means a document gets uploaded later
  // and feeders are ignored. Both are switchable afterwards from the card.
  // `name` doubles as the section_code server-side, so it is capped at 50 chars
  // and cannot contain / \ or %.
  addCustomSection: async (
    cycleId: string,
    payload: { name: string; feeders: string[]; mode: "generate" | "extract" },
  ): Promise<CycleReportSection[]> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/sections/custom`,
      payload,
    )
    return data.sections ?? data
  },

  // `force=true` lets the PM remove required sections after confirming the
  // warning dialog. Locked sections still 409 either way — caller must unlock
  // first.
  removeOptionalSection: async (
    cycleId: string,
    sectionCode: string,
    force = false,
  ): Promise<CycleReportSection[]> => {
    const { data } = await apiClient.delete(
      `/pm/cycles/${cycleId}/sections/optional/${encodeURIComponent(sectionCode)}${force ? "?force=true" : ""}`,
    )
    return data.sections ?? data
  },

  getAvailableOptional: async (
    cycleId: string,
  ): Promise<AvailableOptionalSection[]> => {
    const { data } = await apiClient.get(
      `/pm/cycles/${cycleId}/sections/optional/available`,
    )
    return data.available ?? data
  },

  // ───── Stage 8 — Assemble & Final Report ─────────────────────────────

  assemblyReadiness: async (cycleId: string): Promise<AssemblyReadiness> => {
    const { data } = await apiClient.get(
      `/pm/cycles/${cycleId}/assembly-readiness`,
    )
    return data
  },

  // Check the assembled report against what the departments submitted.
  //
  // ~16 model calls server-side, so the 30s client default would abort a run
  // that was about to succeed — and the work is saved before the response is
  // sent, so an aborted request loses the answer while the server carries on.
  //
  // Now started in the background and polled, so a long report can never
  // time out: each request is short, however long the run. Callers still get
  // one promise that resolves with the validation. `onStage` hears the
  // server's progress line on every poll.
  validateReport: async (
    cycleId: string,
    onStage?: (stage: string | null) => void,
  ): Promise<{ validation: ReportValidation }> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/validate`,
      undefined,
      { params: { background: true } },
    )
    const validation = await pmApi.waitForValidationJob(data.job_id, onStage)
    return { validation }
  },

  getValidationJob: async (jobId: string): Promise<ValidationJob> => {
    const { data } = await apiClient.get(`/pm/validation-jobs/${jobId}`)
    return data
  },

  // This admin's own past Annual Report Validator runs, newest first.
  listExternalValidations: async (): Promise<ValidationJobSummary[]> => {
    const { data } = await apiClient.get("/pm/validation-jobs")
    return data.jobs ?? []
  },

  // Re-run a job with the report, brief, concepts and tone it already saved
  // - no re-upload.
  retryExternalValidation: async (jobId: string): Promise<{ job_id: string }> => {
    const { data } = await apiClient.post(`/pm/validation-jobs/${jobId}/retry`)
    return data
  },

  // Poll a validation job until it finishes. Resolves with the validation,
  // or throws with the job's own error so the toast says what went wrong.
  waitForValidationJob: async (
    jobId: string,
    onStage?: (stage: string | null) => void,
  ): Promise<ReportValidation> => {
    while (true) {
      const job = await pmApi.getValidationJob(jobId)
      if (job.status === "completed" && job.validation) return job.validation
      if (job.status === "failed") {
        throw new Error(job.error || "Validation failed. Please try again.")
      }
      onStage?.(job.stage)
      await wait(JOB_POLL_MS)
    }
  },

  // Same checks on any report the PM uploads, against the sources uploaded
  // with it. Nothing is stored. Longer timeout than validateReport: department
  // files go through the fact extractor first.
  // Annual Report Validator: start validating an external report. Answers
  // with a job id straight away; the run page polls it.
  startExternalValidation: async (input: ExternalReportInput): Promise<{ job_id: string }> => {
    const form = new FormData()
    form.append("report", input.report)
    form.append("brief", input.brief)
    if (input.briefFile) {
      form.append("brief_file", input.briefFile)
    }
    form.append("concepts", JSON.stringify(input.concepts))
    if (input.conceptFile) {
      form.append("concept_file", input.conceptFile)
    }
    form.append("tone_text", input.toneText)
    if (input.toneFile) {
      form.append("tone_file", input.toneFile)
    }
    const { data } = await apiClient.post("/pm/validate-upload", form, {
      headers: { "Content-Type": undefined },
      // Only the upload itself; the checks run after this answers.
      timeout: 120_000,
    })
    return data
  },

  // 5 min — backend writes the exec summary, checks every section's title,
  // embeds the report and extracts its figures, one AI call after another. A
  // long report ran past the old 120s; the browser then gave up while the
  // server carried on and saved the report anyway. refresh=true regenerates.
  assembleReport: async (
    cycleId: string,
    refresh = false,
  ): Promise<FinalReport> => {
    const { data } = await apiClient.post<
      { success: boolean; report: FinalReport } | FinalReport
    >(
      `/pm/cycles/${cycleId}/assemble${refresh ? "?refresh=true" : ""}`,
      undefined,
      { timeout: 300000 },
    )
    return (data as { report?: FinalReport }).report ?? (data as FinalReport)
  },

  // Start assembling in the background — answers in about a second, so the
  // normal timeout is plenty. The caller then polls getAssembleJob(job_id)
  // (see waitForAssembleJob). already_running = the cycle was already
  // assembling (a double click); job_id is that run's job.
  startAssemble: async (
    cycleId: string,
    refresh = false,
  ): Promise<{ status: "running"; job_id: string; already_running: boolean }> => {
    const params = refresh ? "background=true&refresh=true" : "background=true"
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/assemble?${params}`,
    )
    return data
  },

  /** A background assemble's state; `error` is set when it failed. */
  getAssembleJob: async (
    jobId: string,
  ): Promise<{ status: "running" | "completed" | "failed"; error: string | null }> => {
    const { data } = await apiClient.get(`/pm/assemble-jobs/${jobId}`)
    return data
  },

  getFinalReport: async (cycleId: string): Promise<FinalReport> => {
    const { data } = await apiClient.get<
      { report: FinalReport } | FinalReport
    >(`/pm/cycles/${cycleId}/final-report`)
    return (data as { report?: FinalReport }).report ?? (data as FinalReport)
  },

  // Start translating the assembled report into Arabic. Answers at once; the
  // caller polls getTranslationJob(job_id). already_running = a translation
  // was already going (a double click); job_id is that run's job.
  // first = the first-time Create Arabic: the server answers 409 when the
  // Arabic already exists, so a stale page can't translate it twice.
  startTranslation: async (
    cycleId: string,
    first: boolean,
  ): Promise<{ status: "running"; job_id: string; already_running: boolean }> => {
    const { data } = await apiClient.post(`/pm/cycles/${cycleId}/translate`, null, {
      params: first ? { first: true } : undefined,
    })
    return data
  },

  /** The translation running for this cycle (job_id null when none). */
  getRunningTranslation: async (cycleId: string): Promise<{ job_id: string | null }> => {
    const { data } = await apiClient.get(`/pm/cycles/${cycleId}/translate/running`)
    return data
  },

  /** Start translating the file attached to a section into the cycle's language. */
  startSectionTranslation: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<{ status: "running"; job_id: string; already_running: boolean }> => {
    const { data } = await apiClient.post(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/translate`,
    )
    return data
  },

  /** A section's translation state, for its progress note and banner. */
  getSectionTranslation: async (
    cycleId: string,
    sectionCode: string,
  ): Promise<SectionTranslation> => {
    const { data } = await apiClient.get(
      `/pm/cycles/${cycleId}/sections/${encodeURIComponent(sectionCode)}/translation`,
    )
    return data
  },

  /** A translation's state: "brief" first, then "translate" with done/total. */
  getTranslationJob: async (jobId: string): Promise<TranslationJob> => {
    const { data } = await apiClient.get(`/pm/translation-jobs/${jobId}`)
    return data
  },

  /** The Arabic translation of the assembled report. 404 if never translated. */
  getArabicReport: async (cycleId: string): Promise<FinalReport> => {
    const { data } = await apiClient.get<FinalReport>(
      `/pm/cycles/${cycleId}/final-report/arabic`,
    )
    return data
  },

  /** Edit report: saves the PM's hand edits to the whole English report.
   *  Only after the client asked for changes; the first save makes the next
   *  version. 409 otherwise, or once the report is locked. */
  saveReport: async (cycleId: string, body: ArabicEditBody): Promise<FinalReport> => {
    const { data } = await apiClient.put<FinalReport>(`/pm/cycles/${cycleId}/final-report`, body)
    return data
  },

  /** Saves the PM's hand edits to the whole Arabic report. Only the text
   *  changes; after the client asked for changes this makes the next Arabic
   *  version. 409 while the Arabic is with the client or after they approved it. */
  saveArabicReport: async (
    cycleId: string,
    body: ArabicEditBody,
  ): Promise<FinalReport> => {
    const { data } = await apiClient.put<FinalReport>(
      `/pm/cycles/${cycleId}/final-report/arabic`,
      body,
    )
    return data
  },

  // Stage 9a — render the assembled report to a downloadable file.
  // Backend returns the file as a binary stream with Content-Disposition for
  // the filename. 9a supports docx; pdf returns 501 until 9b ships.
  // CRITICAL: responseType "blob" — without it axios tries to JSON-parse the
  // binary and corrupts the file.
  renderReport: async (
    cycleId: string,
    format: "docx" | "pdf" | "idml",
  ): Promise<{ blob: Blob; filename: string }> => {
    try {
      const response = await apiClient.post(
        `/pm/cycles/${cycleId}/render?format=${format}`,
        null,
        { responseType: "blob", timeout: 120000 },
      )
      const filename =
        parseContentDispositionFilename(
          response.headers?.["content-disposition"],
        ) ?? `Annual_Report.${format}`
      return { blob: response.data as Blob, filename }
    } catch (err: unknown) {
      // When responseType is "blob", error bodies are also Blobs. Read the
      // blob as text so we can surface the backend's `detail` message in the
      // toast instead of a generic "Request failed".
      const decoded = await decodeBlobError(err)
      if (decoded) throw new Error(decoded)
      throw err
    }
  },
}

// Pull `filename` from a Content-Disposition header. Handles both the legacy
// `filename="..."` form and the UTF-8 form `filename*=UTF-8''<encoded>`.
function parseContentDispositionFilename(header?: string): string | null {
  if (!header) return null
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      // fall through to the standard form
    }
  }
  const match = header.match(/filename="?([^";]+)"?/i)
  return match ? match[1].trim() : null
}

// Read an axios error whose `response.data` is a Blob and pull out the
// FastAPI `{ detail }` string for surfacing in a toast. Returns null if the
// error didn't carry a parseable blob body.
async function decodeBlobError(err: unknown): Promise<string | null> {
  if (!err || typeof err !== "object") return null
  // After the global apiClient interceptor runs, the rejection shape is
  // `{ message, status, details, error }`. When responseType was "blob",
  // `details` ends up being the raw Blob (the interceptor doesn't try to
  // parse it). Look in both possible spots defensively.
  const candidate =
    (err as { details?: unknown }).details ??
    (err as { response?: { data?: unknown } }).response?.data
  if (!(candidate instanceof Blob)) return null
  try {
    const text = await candidate.text()
    const parsed = JSON.parse(text) as {
      detail?: unknown
      message?: unknown
    }
    const detail = parsed.detail ?? parsed.message
    if (typeof detail === "string") return detail
    if (Array.isArray(detail)) {
      const flat = detail
        .map((d) => (d as { msg?: string })?.msg)
        .filter(Boolean)
        .join("; ")
      return flat || null
    }
    return null
  } catch {
    return null
  }
}
