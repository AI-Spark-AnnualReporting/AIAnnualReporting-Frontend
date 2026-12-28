import { useState } from "react"
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { annualDesignApi, downloadAnnualReport } from "@/lib/api/annual-design"
import { pmApi } from "@/lib/api/pm"
import type {
  ArabicEditBody,
  DepartmentClaimInput,
  DepartmentClaimsResponse,
  DraftFindingsResponse,
  ExternalReportInput,
  ResolveFindingPayload,
} from "@/lib/api/pm"
import { QUERY_KEYS } from "@/lib/constants"
import {
  addSubsectionInstruction,
  insertSubsection,
  type Placement,
} from "@/lib/sectionOutline"
import type {
  ContentLanguage,
  CycleReportSection,
  FinalReport,
  PlanResponse,
  ReportTheme,
  SectionMode,
  WritingStyle,
} from "@/types"

// Whether a cycle is ready to enter the Report Builder.
export function useBuildReadiness(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.BUILD_READINESS(cycleId),
    queryFn: () => pmApi.buildReadiness(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
  })
}

// The cycle's stored pre-build draft findings. Read-only — it never triggers
// the check, so landing on the cycle page costs nothing. `checked_at: null`
// means the PM has not run the check yet.
export function useDraftFindings(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.DRAFT_FINDINGS(cycleId),
    queryFn: () => pmApi.draftFindings(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
  })
}

// The PM's consent, and the end of the findings stage. Not optimistic: the
// caller navigates into the builder on success, so a failure must stay put
// rather than land him on a page he never actually unlocked.
/**
 * Validate the assembled report.
 *
 * Not optimistic and deliberately slow: the run is ~16 model calls. The result
 * is stored server-side before the response is sent, so a dropped connection
 * costs the response and never the work — the panel reads the stored validation
 * on the next load either way.
 */
// `stage` is the server's progress line while the run is polled.
export function useValidateReport(cycleId: string) {
  const qc = useQueryClient()
  const [stage, setStage] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: () => {
      setStage(null)
      return pmApi.validateReport(cycleId, setStage)
    },
    // No success toast. The result is a panel and a statement page on screen,
    // both of which say more than a count in a corner, and the toast landed on
    // top of them the moment they appeared.
    onSuccess: async () => {
      // The assembled report now carries a validation, which changes both what
      // the document prints and what the report page shows beneath it.
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLED_REPORT(cycleId) })
      // Awaited, so the loader closes on the result: it used to close first
      // and show the old copy ("Not checked yet") until the reload landed.
      await qc.refetchQueries({ queryKey: QUERY_KEYS.PM_FINAL_REPORT(cycleId) })
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't validate the report")),
  })
  return { ...mutation, stage }
}

// Annual Report Validator: upload an external report and start its job.
// No toast on failure: the form shows the server's reason next to the
// Validate button, the way admin's Centriyon page does.
export function useStartExternalValidation() {
  return useMutation({
    mutationFn: (input: ExternalReportInput) => pmApi.startExternalValidation(input),
  })
}

// Re-run a past external validation with no re-upload.
export function useRetryExternalValidation() {
  return useMutation({
    mutationFn: (jobId: string) => pmApi.retryExternalValidation(jobId),
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't start the retry")),
  })
}

// A validation job, re-read every 3s until it finishes.
export function useValidationJob(jobId: string) {
  return useQuery({
    queryKey: ["validation-job", jobId],
    queryFn: () => pmApi.getValidationJob(jobId),
    refetchInterval: (query) =>
      query.state.data?.status === "running" || !query.state.data ? 3000 : false,
  })
}

// This admin's own past Annual Report Validator runs, for the "previous
// validations" list above the form.
export function useExternalValidations() {
  return useQuery({
    queryKey: ["external-validations"],
    queryFn: () => pmApi.listExternalValidations(),
    // Re-read whenever the form opens. Under the app's 60s default, a run
    // finished a moment ago was missing from the list after Back.
    staleTime: 0,
    // And keep no copy once the form is left: otherwise coming back shows the
    // old list for a moment before the fresh one replaces it. With none kept,
    // the cards show their loading placeholders, then the fresh list - the
    // same as admin's page in Centriyon.
    gcTime: 0,
  })
}

export function useLockDraftFindings(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pmApi.lockDraftFindings(cycleId),
    onSuccess: (data) => {
      qc.setQueryData(QUERY_KEYS.DRAFT_FINDINGS(cycleId), data)
    },
    onError: (err: MutationError) => {
      // Already locked is not a failure — it is the state the PM was asking
      // for. It happens when the page was rendered before an earlier lock
      // (another tab, or a back-navigation to stale data). Refresh instead of
      // blocking them, and let the caller carry on to the builder.
      if (isAlreadyLocked(err)) {
        qc.invalidateQueries({ queryKey: QUERY_KEYS.DRAFT_FINDINGS(cycleId) })
        return
      }
      toast.error(readError(err, "Could not open the Report Builder"))
    },
  })
}

/** A lock refused because the cycle is already locked, rather than a real error. */
export function isAlreadyLocked(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409
}

// Run the checks. N+1 model calls server-side, so this is slow by design —
// callers show a pending state rather than an optimistic one.
export function useCheckDrafts(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pmApi.checkDrafts(cycleId),
    onSuccess: (result: DraftFindingsResponse) => {
      qc.setQueryData(QUERY_KEYS.DRAFT_FINDINGS(cycleId), result)
      toast.success(
        result.findings.length === 0
          ? "No problems found in the department drafts"
          : `${result.findings.length} thing${result.findings.length === 1 ? "" : "s"} to check`,
      )
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't check the drafts")),
  })
}

// What each approved department stated. Read-only — landing on the claims page
// costs nothing. A department with an empty list and a null extracted_at never
// had its claims read, which the page turns into its Extract-claims state.
export function useDepartmentClaims(cycleId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.DEPARTMENT_CLAIMS(cycleId),
    queryFn: () => pmApi.departmentClaims(cycleId),
    enabled: !!cycleId && enabled,
    staleTime: 0,
  })
}

// A department's facts look short when this many figures in its answers are
// in no fact. Below it, a figure the department repeated in passing is not
// worth a warning.
export const FACTS_SHORT_AT = 5

/** Departments whose fact list looks short, by name. The draft check trusts
 *  that list, so their "unsupported claim" findings may be wrong. */
export function departmentsWithShortFacts(data: DepartmentClaimsResponse | undefined): string[] {
  return (data?.departments ?? [])
    // A department already read again is not warned about twice: the re-read
    // filled what it could, and the draft check allows for the rest.
    .filter((d) => !d.facts_reread && (d.figures_not_in_facts ?? 0) >= FACTS_SHORT_AT)
    .map((d) => d.department)
}

/** "Human Resources'" / "Human Resources' and Finance's" */
export function possessiveNames(names: string[]): string {
  const owned = names.map((n) => (n.endsWith("s") ? `${n}'` : `${n}'s`))
  if (owned.length <= 1) return owned.join("")
  return `${owned.slice(0, -1).join(", ")} and ${owned[owned.length - 1]}`
}

// Fill in claims for departments missing them. One model call per missing
// department, so it is slow by design — the caller shows a pending state.
export function useExtractDepartmentClaims(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pmApi.extractDepartmentClaims(cycleId),
    onSuccess: (result: DepartmentClaimsResponse) => {
      qc.setQueryData(QUERY_KEYS.DEPARTMENT_CLAIMS(cycleId), result)
      toast.success(
        result.total_claims === 0
          ? "Nothing could be read from the answers"
          : `Read ${result.total_claims} facts`,
      )
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't read the departments' answers")),
  })
}

type FactChange =
  | { action: "save"; claimId?: string; input: DepartmentClaimInput }
  | { action: "remove"; claimId: string }

/** Add (no claimId), correct or remove one fact of a department. Spark only. */
export function useChangeFact(cycleId: string, sessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (change: FactChange) => {
      if (change.action === "remove") return pmApi.removeDepartmentClaim(sessionId, change.claimId)
      if (change.claimId) return pmApi.updateDepartmentClaim(sessionId, change.claimId, change.input)
      return pmApi.addDepartmentClaim(sessionId, change.input)
    },
    onSuccess: (result: DepartmentClaimsResponse, change) => {
      qc.setQueryData(QUERY_KEYS.DEPARTMENT_CLAIMS(cycleId), result)
      // The department's Facts step shows the same list.
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId) })
      toast.success(change.action === "remove" ? "Fact removed" : "Fact saved")
    },
    onError: (err: MutationError) => toast.error(readError(err, "Couldn't save the change")),
  })
}

// Resolve one finding. "edited"/"removed" rewrite the department's approved
// submission, so the session caches are invalidated too — the PM can open that
// submission from the finding and would otherwise see the pre-correction text.
// Shared mutation key for every resolve on a cycle, so the page can tell when
// all writes have settled and do one reconciling refetch.
export const FINDING_WRITE_KEY = (cycleId: string) => ["pm", "cycle", cycleId, "finding-write"]

// Serialize the resolves for a cycle. The server does a read-modify-write on the
// whole draft_findings JSONB, so two concurrent writes would lose one another's
// change — working through a list of findings is exactly the case that produces
// rapid successive clicks. Same approach as HOD question curation
// (hooks/useHod.ts): the screen updates instantly, only the network sends queue.
const cycleWriteChains = new Map<string, Promise<unknown>>()
function serializeWrite<T>(cycleId: string, run: () => Promise<T>): Promise<T> {
  const prev = cycleWriteChains.get(cycleId) ?? Promise.resolve()
  const result = prev.then(run, run)
  cycleWriteChains.set(cycleId, result.then(() => undefined, () => undefined))
  return result
}

/* Resolve one finding.
 *
 * Optimistic rather than batched: the click lands on screen with no wait, and
 * the write still goes immediately. Holding a session's worth of decisions in
 * memory and saving once would lose the lot on a closed tab — and an edit
 * rewrites the department's real submission, so the report text and the
 * findings would disagree until the save.
 *
 * The server response is deliberately NOT written back per call: a queued write
 * returning mid-sequence would overwrite the optimistic state of findings the
 * PM has clicked since. The page reconciles once, when the queue drains. */
export function useResolveFinding(cycleId: string) {
  const qc = useQueryClient()
  const key = QUERY_KEYS.DRAFT_FINDINGS(cycleId)

  return useMutation({
    mutationKey: FINDING_WRITE_KEY(cycleId),
    mutationFn: ({
      findingId,
      payload,
    }: {
      findingId: string
      payload: ResolveFindingPayload
    }) => serializeWrite(cycleId, () => pmApi.resolveFinding(cycleId, findingId, payload)),

    onMutate: async ({ findingId, payload }) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<DraftFindingsResponse>(key)
      if (prev) qc.setQueryData<DraftFindingsResponse>(key, applyResolve(prev, findingId, payload))
      return { prev }
    },

    // Put the previous state back, so a failed write does not leave the screen
    // claiming a correction that never landed.
    onError: (err: MutationError, _vars, context) => {
      const prev = (context as { prev?: DraftFindingsResponse } | undefined)?.prev
      if (prev) qc.setQueryData(key, prev)
      toast.error(readError(err, "Couldn't save that change"))
    },

    onSettled: (_data, _err, variables) => {
      if (variables.payload.action !== "accepted") {
        qc.invalidateQueries({ queryKey: ["pm", "session"] })
        qc.invalidateQueries({ queryKey: ["session"] })
      }
    },
  })
}

/* The optimistic shape of one resolve, matching what the server will store.
 *
 * `undo` reopens and drops the resolution; everything else marks the finding
 * and records who did it. The text this writes is only what the screen shows
 * until the reconciling refetch — the server remains the source of truth. */
function applyResolve(
  prev: DraftFindingsResponse,
  findingId: string,
  payload: ResolveFindingPayload,
): DraftFindingsResponse {
  const now = new Date().toISOString()

  const findings = prev.findings.map((f) => {
    if (f.id !== findingId) return f
    if (payload.action === "undo") {
      return { ...f, status: "open" as const, resolution: null }
    }
    const status =
      payload.action === "edited"
        ? ("corrected" as const)
        : payload.action === "removed"
          ? ("removed" as const)
          : ("accepted" as const)
    const side = f.sides.find((sd) => sd.session_id === payload.session_id) ?? f.sides[0]
    return {
      ...f,
      status,
      resolution: {
        session_id: payload.action === "accepted" ? null : (side?.session_id ?? null),
        action: payload.action,
        from: payload.action === "accepted" ? null : (side?.sentence ?? null),
        to: payload.action === "edited" ? (payload.sentence ?? null) : null,
        by: "",
        at: now,
      },
    }
  })

  return {
    ...prev,
    findings,
    open_count: findings.filter((f) => f.status === "open").length,
  }
}

// Batch 1: what each "Drafted for you" section starts from (last year's text,
// the company description, an upload, or missing).
export function useBatchOneBaseTexts(cycleId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_BATCH_ONE_BASE_TEXTS(cycleId),
    queryFn: () => pmApi.batchOneBaseTexts(cycleId),
    enabled: !!cycleId && enabled,
    staleTime: 0,
  })
}

// Batch 1: upload or remove last year's text for one section. Both refresh the
// status list; errors are shown by the caller next to the card.
export function useBaseTextUpload(cycleId: string) {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.PM_BATCH_ONE_BASE_TEXTS(cycleId) })
  const upload = useMutation({
    mutationFn: ({ sectionCode, file }: { sectionCode: string; file: File }) =>
      pmApi.uploadBaseText(cycleId, sectionCode, file),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) => pmApi.removeBaseText(cycleId, sectionCode),
    onSuccess: refresh,
  })
  return { upload, remove }
}

// Resolved report sections for a cycle (PM-access).
export function usePMCycleSections(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
    queryFn: () => pmApi.getCycleSections(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
  })
}

// The company's previous manual-section content, used to pre-fill the
// human-voice sections in the builder. Company-scoped — companyId comes from
// the authenticated user (/auth/me). Read-only. Cached longer than the cycle
// queries — prior-cycle content doesn't change during a build session.
//
// contentLanguage is the language of the report being created (the cycle's
// content_language). The backend filters previous content to that language, so
// an English report is never pre-filled with Arabic content (and vice versa).
// It's part of the cache key so English/Arabic suggestions cache separately.
export function usePreviousManualSections(
  companyId: string | null | undefined,
  contentLanguage?: ContentLanguage,
) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_COMPANY_PREV_MANUAL(companyId ?? "", contentLanguage),
    queryFn: () =>
      pmApi.previousManualSections(companyId as string, contentLanguage),
    enabled: !!companyId,
    staleTime: 5 * 60 * 1000,
  })
}

// Draft a whole human-voice statement (Chairman's Statement, CEO's Review) on
// demand.
//
// A mutation, not a query, and deliberately so: this is an LLM call that must
// fire on the PM's press and on nothing else. A query would invite a refetch on
// mount, on window focus, or as a side effect of an unrelated invalidation.
//
// It writes nothing server-side, so there is no section cache to patch — the
// drafted text lands in the panel's editor, and the existing manual-content save
// is what stores it once the PM accepts. Failures are rendered in the panel next
// to the button that caused them (with a Try again) instead of toasted, because
// "not enough material yet" needs a sentence, not a red flash.
export function useDraftStatement(cycleId: string) {
  return useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) =>
      pmApi.draftStatement(cycleId, sectionCode),
  })
}

// Whether a draft is possible for one of the assisted statements, asked before
// the option is offered. A brand-new company has no previous statement and often
// no submitted department material, so the draft would refuse — and we should
// not offer something we cannot deliver.
//
// A query, unlike the draft itself, and safely so: it costs no model call and
// writes nothing, so a refetch on mount or on an unrelated invalidation is
// harmless. `enabled` is the caller's promise that this is one of the two
// assisted codes AND that the picker is actually on screen; nothing else asks.
//
// One short retry and no more: the picker is held in front of the PM until this
// answers, and the caller reads a failure as "available" anyway, so a long
// backoff would only delay a fallback it is going to make regardless.
export function useDraftAvailability(
  cycleId: string,
  sectionCode: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_DRAFT_AVAILABILITY(cycleId, sectionCode),
    queryFn: () => pmApi.draftAvailability(cycleId, sectionCode),
    enabled: enabled && !!cycleId && !!sectionCode,
    // Material keeps arriving as departments submit, so don't hold the answer
    // for long — but don't re-ask every time the PM flips back to the picker
    // either.
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}

// Shared error shape. apiClient normalizes errors to { message, status, ... } but
// keep the legacy .response.data.detail path too in case anything bypasses the
// interceptor. Whatever we surface, coerce to string — toast.error/React crash
// if handed an object child.
export type MutationError = {
  message?: unknown
  // HTTP status, set by the apiClient error normalizer. Callers that treat a
  // specific code as a state (e.g. 409 = locked) read it from here.
  status?: number
  response?: { data?: { detail?: unknown } }
}

// Patch the affected section into the list cache for INSTANT feedback, then
// invalidate so the list refetches the authoritative GET /sections shape.
//
// The optimistic patch alone is fragile: it only replaces a row when the
// mutation response's `section_code` matches a list row. If the two responses
// disagree on shape (a backend inconsistency seen elsewhere in this file), the
// map matches nothing, the cache is unchanged, and the UI doesn't update until
// a manual refresh refetches /sections. The follow-up invalidate makes the UI
// self-heal regardless: it refetches the same data a manual refresh would —
// which GET /sections now returns complete (attachment/verified/locked_at
// included), so it no longer risks snapping the panel back to a field-less
// version. Readiness is invalidated too (independent query).
/**
 * Mark a just-saved section as edited in the cached validation result, so the
 * validation page shows it "Fixed" the moment the PM goes back, instead of
 * after its (slow) refetch. The refetch still runs and has the final word -
 * e.g. an edit undone exactly stops counting. Only for validations that stored
 * section fingerprints; older ones are left alone, as the server leaves them.
 */
function markEditedSinceCheck(
  qc: ReturnType<typeof useQueryClient>,
  cycleId: string,
  sectionCode: string,
) {
  qc.setQueryData<FinalReport>(QUERY_KEYS.PM_FINAL_REPORT(cycleId), (old) => {
    const validation = old?.validation
    if (!old || !validation?.section_hashes?.[sectionCode]) return old
    const edited = validation.edited_since_check ?? []
    if (edited.includes(sectionCode)) return old
    return {
      ...old,
      validation: { ...validation, edited_since_check: [...edited, sectionCode] },
    }
  })
  qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_FINAL_REPORT(cycleId) })
}

function patchSectionInList(
  qc: ReturnType<typeof useQueryClient>,
  cycleId: string,
  updated: CycleReportSection,
) {
  qc.setQueryData<CycleReportSection[]>(
    QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
    (old) => {
      if (!old) return old
      // MERGE, don't replace: some mutation responses omit routing-critical
      // fields (e.g. saveManualContent doesn't echo `content_source`). A full
      // replace would set those to undefined and mis-route the panel — a manual
      // narrative section would flip to the upload dropzone because
      // `content_source !== "narrative"`. Spreading the response over the
      // existing row keeps omitted fields and applies only what changed.
      return old.map((s) =>
        s.section_code === updated.section_code ? { ...s, ...updated } : s,
      )
    },
  )
  markEditedSinceCheck(qc, cycleId, updated.section_code)
  qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
  qc.invalidateQueries({ queryKey: QUERY_KEYS.BUILD_READINESS(cycleId) })
  // Lock/unlock changes the assemble gate (locked count, can_assemble,
  // unlocked_sections). The Assemble button reads this independent query, so
  // refetch it too — otherwise its "(locked/total)" count stays stale until a
  // manual refresh.
  qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLY_READINESS(cycleId) })
}

export function readError(err: MutationError, fallback: string): string {
  const candidate = err?.message ?? err?.response?.data?.detail
  if (typeof candidate === "string" && candidate.trim()) return candidate
  return fallback
}

// Attach-mode mutations. Each returns the updated section, which we splice into
// the list query cache so the right panel and left list update immediately.

export function useAttachUpload(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      file,
      translate = false,
    }: {
      sectionCode: string
      file: File
      // The PM agreed to have this file translated into the cycle's language.
      translate?: boolean
    }) => pmApi.attachUpload(cycleId, sectionCode, file, translate),
    onSuccess: (section, { sectionCode }) => {
      patchSectionInList(qc, cycleId, section)
      // A new file ends any translation state of the old one.
      qc.invalidateQueries({ queryKey: sectionTranslationKey(cycleId, sectionCode) })
      toast.success("Document uploaded")
    },
    onError: (err: MutationError) => toast.error(readError(err, "Upload failed")),
  })
}

// Extract-mode: persist the PM's edits to the AI-extracted content. The
// document stays attached; only the body changes.
export function useSetExtractContent(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      content,
      typedByPm = true,
    }: {
      sectionCode: string
      content: string
      typedByPm?: boolean
    }) => pmApi.setExtractContent(cycleId, sectionCode, content, typedByPm),
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
      toast.success("Content saved")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to save content")),
  })
}

export function useRemoveAttachment(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) =>
      pmApi.removeAttachment(cycleId, sectionCode),
    onSuccess: (section, { sectionCode }) => {
      patchSectionInList(qc, cycleId, section)
      // No file, no "translated from this file" banner.
      qc.invalidateQueries({ queryKey: sectionTranslationKey(cycleId, sectionCode) })
      toast.success("Document removed")
    },
    onError: (err: MutationError) => toast.error(readError(err, "Failed to remove document")),
  })
}

// Stage 7a — generate narrative content for a single AI-written section.
export function useGenerateSection(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) =>
      pmApi.generateSection(cycleId, sectionCode),
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
      toast.success("Section generated")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Generation failed")),
  })
}

// Manual-content sections (`ai_allowed = false`). PM types the body directly
// — no AI, no feeder. Save overwrites the section's content.
export function useSaveManualContent(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      content,
      typedByPm = true,
    }: {
      sectionCode: string
      content: string
      // False when the text is an AI statement draft: its figures must still
      // trace to a source.
      typedByPm?: boolean
    }) => pmApi.saveManualContent(cycleId, sectionCode, content, typedByPm),
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
      toast.success("Section saved")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to save section")),
  })
}

// Analyze-mode: (re-)trigger the analyze agent for a section.
export function useRunAnalysis(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) =>
      pmApi.runAnalysis(cycleId, sectionCode),
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
      toast.success("Analysis triggered")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to trigger analysis")),
  })
}

// Analyze-mode: override or clear the AI findings. Pass null to clear.
export function useSetAnalyzeContent(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      content,
    }: {
      sectionCode: string
      content: string | null
    }) => pmApi.setAnalyzeContent(cycleId, sectionCode, content, true),
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
      toast.success("Content saved")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to save content")),
  })
}

// Hand-edited body for an AI-written section (generate/analyze): one PUT of the
// raw Markdown the PM typed.
//
// Silent on success, like useRefineSection below — the preview re-rendering is
// the feedback, and a toast per edit would nag in a screen built for many small
// passes. Errors still toast.
export function useSaveGenerateContent(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      content,
    }: {
      sectionCode: string
      content: string
    }) => pmApi.saveContent(cycleId, sectionCode, content, true),
    // Write the typed text into the cache before the round-trip so the preview
    // swaps the instant the editor closes, and roll it back if the PUT fails —
    // same shape as useReorderSections.
    onMutate: async ({ sectionCode, content }) => {
      await qc.cancelQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      const previous = qc.getQueryData<CycleReportSection[]>(
        QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
      )
      if (previous) {
        qc.setQueryData<CycleReportSection[]>(
          QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
          previous.map((s) =>
            s.section_code === sectionCode ? { ...s, content } : s,
          ),
        )
      }
      return { previous }
    },
    // The server normalises headings inside the body, so its echo — not the
    // optimistic draft above — is what the preview must end up rendering.
    onSuccess: (section) => {
      patchSectionInList(qc, cycleId, section)
    },
    onError: (err: MutationError, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId), context.previous)
      }
      if (err?.status === 409) {
        // Locked while the PM was editing (another tab, or another PM). Refetch
        // so the panel flips to its read-only view instead of quietly dropping
        // the edit.
        qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
        toast.error("This section is locked.")
        return
      }
      toast.error(readError(err, "Failed to save section"))
    },
  })
}

// Stage 7b — refine an existing draft with a natural-language instruction.
// Silent on success — refines happen many times in a session; the preview swap
// is the visible feedback. Errors still toast.
export function useRefineSection(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      instruction,
    }: {
      sectionCode: string
      instruction: string
    }) => pmApi.refineSection(cycleId, sectionCode, instruction),
    onSuccess: (section) => {
      // The AI can hand the text back unchanged (it may think it already
      // does what was asked). Said out loud, or Send looks broken: there is
      // no new text and no Undo.
      const before = qc
        .getQueryData<CycleReportSection[]>(QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId))
        ?.find((s) => s.section_code === section.section_code)?.content
      if (before !== undefined && (before ?? "").trim() === (section.content ?? "").trim()) {
        toast.info("The AI made no change. Edit the text by hand, or Ignore the finding.")
      }
      patchSectionInList(qc, cycleId, section)
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Refinement failed")),
  })
}

// Add one subsection to a section.
//
// Two different operations behind one call, because a subsection is a heading
// in the body and the two kinds of section own their bodies differently:
//
//   generate / analyze — refine rewrites the whole body, so the AI writes the
//     new subsection's prose from the department material and places it where
//     the instruction says. Rule 4 of the refiner prompt reproduces every other
//     heading verbatim, so nothing else moves.
//
//   manual / extract — refine refuses these modes outright; the PM owns the
//     text. The heading is spliced into the body and they write under it.
//
// The caller passes the section itself rather than a code, because the branch
// and the splice both need its mode and its current content.
export function useAddSubsection(cycleId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({
      section,
      name,
      placement,
    }: {
      section: CycleReportSection
      name: string
      placement: Placement
    }) => {
      const sectionCode = section.section_code

      // pmApi directly rather than the useRefineSection / useSaveManualContent
      // wrappers: each announces its own outcome ("Section saved", "Refinement
      // failed"), which for one click of "Add" is either a second toast or the
      // wrong description of what happened. Going under them lets this hook say
      // one true thing, once, on both paths. The cache patch they do is the
      // line below.
      const saved =
        section.mode === "generate" || section.mode === "analyze"
          ? await pmApi.refineSection(
              cycleId,
              sectionCode,
              addSubsectionInstruction(name, placement),
            )
          : section.mode === "extract"
            ? await pmApi.setExtractContent(
                cycleId,
                sectionCode,
                insertSubsection(section.content, name, placement),
              )
            : await pmApi.saveManualContent(
                cycleId,
                sectionCode,
                insertSubsection(section.content, name, placement),
              )

      patchSectionInList(qc, cycleId, saved)
      return saved
    },
    onSuccess: () => {
      // The refetch is what makes the rail's new subsection row appear without
      // a reload — the parse reads whatever content came back.
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      toast.success("Subsection added")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not add the subsection")),
  })
}

// ───── Stage 8 — Assemble & Final Report ─────────────────────────────

export function useAssemblyReadiness(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_ASSEMBLY_READINESS(cycleId),
    queryFn: () => pmApi.assemblyReadiness(cycleId),
    enabled: !!cycleId,
    staleTime: 0, // reflects live lock progress
  })
}

export function useFinalReport(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_FINAL_REPORT(cycleId),
    queryFn: () => pmApi.getFinalReport(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
    retry: false, // 404 = "not assembled yet" — drive empty state from it
  })
}

// The Arabic translation of the report. 404 = not translated yet, which the
// page reads as "show the Translate button", so no retry.
export function useArabicReport(cycleId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_ARABIC_REPORT(cycleId),
    queryFn: () => pmApi.getArabicReport(cycleId),
    enabled: !!cycleId && enabled,
    staleTime: 0,
    retry: false,
  })
}

/** Saves the PM's hand edits to the Arabic report. */
export function useSaveArabicReport(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ArabicEditBody) => pmApi.saveArabicReport(cycleId, body),
    onSuccess: (report) => {
      qc.setQueryData<FinalReport>(QUERY_KEYS.PM_ARABIC_REPORT(cycleId), report)
      // A save can make the next Arabic version, which History shows.
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_REPORT_REVIEW(cycleId) })
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't save the Arabic report")),
  })
}

// Edit report: saves the PM's edits to the English report. The report page
// reads the saved text from the cache straight away; a save can make the next
// version, which History shows.
export function useSaveReport(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ArabicEditBody) => pmApi.saveReport(cycleId, body),
    onSuccess: (report) => {
      qc.setQueryData<FinalReport>(QUERY_KEYS.PM_FINAL_REPORT(cycleId), report)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLED_REPORT(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_REPORT_REVIEW(cycleId) })
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't save the report")),
  })
}

export function sectionTranslationKey(cycleId: string, sectionCode: string) {
  return ["pm", "cycle", cycleId, "section-translation", sectionCode]
}

// A Report Builder section's upload being translated into the cycle's language
// (English -> Arabic, or Arabic -> English).
// Re-read every 3s while it runs. When a run ends, the section list is
// refreshed so the Arabic text (or the unchanged text, on a failure) shows.
// Off unless `enabled` (Arabic cycle with a file attached).
export function useSectionTranslation(
  cycleId: string,
  sectionCode: string,
  enabled: boolean,
) {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: sectionTranslationKey(cycleId, sectionCode),
    queryFn: () => pmApi.getSectionTranslation(cycleId, sectionCode),
    enabled: !!cycleId && !!sectionCode && enabled,
    refetchInterval: (q) => (q.state.data?.status === "running" ? 3000 : false),
  })

  // React's "store previous value" pattern: a run that was running and no
  // longer is has just written (or given up), so the list must be re-read.
  const status = query.data?.status
  const [prevStatus, setPrevStatus] = useState(status)
  if (prevStatus !== status) {
    setPrevStatus(status)
    if (prevStatus === "running") {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.BUILD_READINESS(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLY_READINESS(cycleId) })
    }
  }
  return query
}

// Starts (or re-starts, for "Try again") a section's translation, then makes
// useSectionTranslation read the new run straight away.
export function useStartSectionTranslation(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    // `documentId` is not sent: it records WHICH file a refused start was
    // for, so the refusal notice never sticks to a later file.
    mutationFn: ({ sectionCode }: { sectionCode: string; documentId?: string }) =>
      pmApi.startSectionTranslation(cycleId, sectionCode),
    onSettled: (_data, _err, { sectionCode }) =>
      qc.invalidateQueries({ queryKey: sectionTranslationKey(cycleId, sectionCode) }),
    onError: (err: MutationError) =>
      toast.error(readError(err, "Couldn't start the translation")),
  })
}

// Starts a translation; the page then follows it with useTranslationJob.
export function useStartTranslation(cycleId: string) {
  return useMutation({
    mutationFn: (first: boolean) => pmApi.startTranslation(cycleId, first),
  })
}

// The translation running for this cycle, read once when the Arabic page
// opens, so a reload during a translation picks its progress up again.
export function useRunningTranslation(cycleId: string) {
  return useQuery({
    queryKey: ["translation-running", cycleId],
    queryFn: () => pmApi.getRunningTranslation(cycleId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
}

// A translation job, re-read every 3s until it finishes. Off while jobId is null.
export function useTranslationJob(jobId: string | null) {
  return useQuery({
    queryKey: ["translation-job", jobId],
    queryFn: () => pmApi.getTranslationJob(jobId as string),
    enabled: !!jobId,
    refetchInterval: (query) =>
      query.state.data?.status === "running" || !query.state.data ? 3000 : false,
  })
}

/**
 * The document as the export engine will print it — the same payload the
 * download is built from.
 *
 * Read by the report page so the cover on screen is the cover in the file. It
 * used to draw its own generic front page, so a PM could pick a navy Bold cover,
 * close the dialog, and see nothing change — while an external reviewer looking
 * at the same report saw the designed one.
 *
 * 422 means "not assembled yet", which the page already handles through the
 * final-report query; no retry, so that state settles immediately.
 */
export function useAssembledReport(cycleId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_ASSEMBLED_REPORT(cycleId),
    queryFn: () => annualDesignApi.assembled(cycleId),
    enabled: !!cycleId && enabled,
    staleTime: 0,
    retry: false,
  })
}

export function useAssembleReport(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ refresh = false }: { refresh?: boolean } = {}) =>
      pmApi.assembleReport(cycleId, refresh),
    onSuccess: (report) => {
      qc.setQueryData<FinalReport>(QUERY_KEYS.PM_FINAL_REPORT(cycleId), report)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLY_READINESS(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_ASSEMBLED_REPORT(cycleId) })
      toast.success(
        report.validation_stale
          ? "Report assembled — validate it again"
          : "Report assembled",
        report.validation_stale
          ? {
              description:
                "The earlier validation describes the previous version, so it is no longer shown or printed.",
              duration: 8000,
            }
          : undefined,
      )
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to assemble report")),
  })
}

// ───── Approve & lock ────────────────────────────────────────────────

// Sign-off state of the cycle's report. Also the source of `report_id`, which
// the Communication Hub rail needs. Refetched on window focus so a reviewer
// approving in the Hub shows up here without a manual reload.
export function useReportApproval(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_REPORT_APPROVAL(cycleId),
    queryFn: () => pmApi.getApproval(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
}

/**
 * Hand a downloaded file to the browser's save, under the given name.
 * Shared by the report page's Export and Create Design's draft download.
 */
export function saveDownloadedFile(rendered: Blob, filename: string): void {
  // An IDML is a zip inside. Left typed as such, the browser sniffs it and
  // saves "Annual_Report.idml.zip", which then gets unpacked into a folder
  // InDesign cannot open. A generic binary type keeps the name as given.
  const blob = filename.toLowerCase().endsWith(".idml")
    ? new Blob([rendered], { type: "application/octet-stream" })
    : rendered
  const url = URL.createObjectURL(blob)
  const a = window.document.createElement("a")
  a.href = url
  a.download = filename
  window.document.body.appendChild(a)
  a.click()
  window.document.body.removeChild(a)
  // Revoke on the next tick so the browser has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

// Stage 9a — render the assembled report to a downloadable file (docx now,
// pdf in 9b). On success, triggers a browser save via anchor-click; pmApi's
// renderReport already decodes blob error bodies so toast messages are
// meaningful.
export function useRenderReport(cycleId: string, arabic = false) {
  return useMutation({
    // Typeset by the shared export engine on the Centriyon side, not by this
    // app's own renderer — that is where the engine lives, and it is the only
    // way the cover, colours and type chosen in the design controls reach the
    // file. The document that comes back is the one the preview showed.
    mutationFn: ({ format }: { format: "docx" | "pdf" | "idml" }) =>
      downloadAnnualReport(cycleId, format, arabic),
    onSuccess: ({ blob, filename }) => {
      saveDownloadedFile(blob, filename)
      toast.success("Document exported")
    },
    onError: (err: Error) =>
      toast.error(err?.message || "Couldn't generate the document"),
  })
}

// ───── Stage 6 — Plan Review ─────────────────────────────────────────

export function usePlan(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId),
    queryFn: () => pmApi.getPlan(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
    retry: false, // 404 / 422 are meaningful — drive empty/error states from them
    // Not on tab focus: Start Building keeps the server busy for minutes, a
    // reload then could fail, and a failed reload used to replace the whole
    // plan page - loader included - with "no plan".
    refetchOnWindowFocus: false,
  })
}

export function useAvailableOptional(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_AVAILABLE_OPTIONAL(cycleId),
    queryFn: () => pmApi.getAvailableOptional(cycleId),
    enabled: !!cycleId,
    staleTime: 0,
  })
}

// Cache helpers — write back the server's authoritative shape so the UI
// reflects changes immediately even if a follow-up GET would lag.
//
// Some backend endpoints (e.g. setFeeders, in practice) may respond with
// `{ success, section }` rather than the full `PlanResponse` we expect.
// Patching the cache with that would erase `feeders`/`themes` and crash any
// reader. Validate the shape first; if it doesn't look like a plan, invalidate
// the query so the UI refetches the canonical data instead.
function looksLikePlan(value: unknown): value is PlanResponse {
  if (!value || typeof value !== "object") return false
  const v = value as Partial<PlanResponse>
  return Array.isArray(v.feeders) && Array.isArray(v.themes)
}

function setPlanCache(
  qc: ReturnType<typeof useQueryClient>,
  cycleId: string,
  plan: PlanResponse,
) {
  if (looksLikePlan(plan)) {
    qc.setQueryData<PlanResponse>(QUERY_KEYS.PM_CYCLE_PLAN(cycleId), plan)
  } else {
    qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
  }
}

function setSectionsCache(
  qc: ReturnType<typeof useQueryClient>,
  cycleId: string,
  sections: CycleReportSection[],
) {
  qc.setQueryData<CycleReportSection[]>(
    QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
    sections,
  )
}

// Generate the plan. Backend runs two LLM passes. There is no regenerate —
// the plan is built once, then edited by hand.
export function useBuildPlan(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pmApi.buildPlan(cycleId),
    onSuccess: (plan) => {
      setPlanCache(qc, cycleId, plan)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_AVAILABLE_OPTIONAL(cycleId) })
      toast.success("Plan generated")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to generate plan")),
  })
}

export function useUpdatePlan(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { headline?: string | null; themes?: ReportTheme[] }) =>
      pmApi.updatePlan(cycleId, payload),
    onSuccess: (plan) => {
      setPlanCache(qc, cycleId, plan)
      toast.success("Plan saved")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to save plan")),
  })
}

// One-way blueprint lock. On success the returned plan carries
// `sections_locked: true`; writing it to the cache flips every gated control
// (sources, reorder, optional add/remove, themes, regenerate) to read-only.
export function useLockPlan(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pmApi.lockPlan(cycleId),
    onSuccess: (plan) => {
      // No success toast: the only caller is Start Building, whose loader is
      // already on screen ticking "Locking the report plan" as this resolves.
      setPlanCache(qc, cycleId, plan)
    },
    // The error toast stays — StartBuildingAction aborts the run on a failed
    // lock and relies on this to say why.
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to lock sections")),
  })
}

// Switch a section's source type via the dedicated endpoint. The response
// section's `mode` is authoritative; patch it into both the sections cache and
// the plan's feeder map immediately so the badge updates without waiting for a
// plan refetch (the feeder map's mode takes priority in the tile display logic).
export function useSetSourceMode(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      sectionCode,
      mode,
    }: {
      sectionCode: string
      mode: SectionMode
    }) => pmApi.setSourceMode(cycleId, sectionCode, mode),
    onSuccess: (section) => {
      // Patch sections cache immediately. MERGE via the shared helper — the
      // endpoint answers with a SectionView, which carries no `layer`,
      // `ai_allowed`, `content_source` or `display_order`. Replacing the row
      // blanked those: the layer badge vanished and, worse, `ai_allowed`
      // undefined made the extract card drop its source picker, so
      // "Upload document later" could never be switched back.
      patchSectionInList(qc, cycleId, section)
      // Also patch the feeder map entry's mode so the badge reflects the new
      // mode instantly — the tile uses entry?.mode ?? s.mode, so a stale feeder
      // entry would show the old badge until the plan refetch completes.
      qc.setQueryData<PlanResponse>(
        QUERY_KEYS.PM_CYCLE_PLAN(cycleId),
        (old) => {
          if (!old) return old
          const hasEntry = old.feeders.some(
            (f) => f.section_code === section.section_code,
          )
          const updatedFeeders = hasEntry
            ? old.feeders.map((f) =>
                f.section_code === section.section_code
                  ? { ...f, mode: section.mode }
                  : f,
              )
            : [
                ...old.feeders,
                {
                  section_code: section.section_code,
                  title: section.title,
                  departments: [],
                  mode: section.mode,
                },
              ]
          return { ...old, feeders: updatedFeeders }
        },
      )
      // Full refetch to pick up any other feeder map changes (cleared feeders etc.).
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to switch source type")),
  })
}

const SET_FEEDERS_KEY = (cycleId: string) => ["setFeeders", cycleId] as const

export function useSetFeeders(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: SET_FEEDERS_KEY(cycleId),
    mutationFn: ({
      sectionCode,
      departmentCodes,
      writingStyle,
    }: {
      sectionCode: string
      departmentCodes: string[]
      writingStyle?: WritingStyle
    }) => pmApi.setFeeders(cycleId, sectionCode, departmentCodes, writingStyle),
    // Optimistically update the plan cache so the pill and counter update the
    // moment the popover closes — independent of what the backend returns
    // (some setFeeders responses are shape-inconsistent in practice).
    onMutate: async ({ sectionCode, departmentCodes }) => {
      await qc.cancelQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
      const previous = qc.getQueryData<PlanResponse>(
        QUERY_KEYS.PM_CYCLE_PLAN(cycleId),
      )
      if (previous && Array.isArray(previous.feeders)) {
        const hasEntry = previous.feeders.some(
          (f) => f.section_code === sectionCode,
        )
        const updatedFeeders = hasEntry
          ? previous.feeders.map((f) =>
              f.section_code === sectionCode
                ? { ...f, departments: departmentCodes }
                : f,
            )
          : [
              ...previous.feeders,
              {
                section_code: sectionCode,
                // Resolve the title from the sections cache if possible.
                title:
                  qc
                    .getQueryData<CycleReportSection[]>(
                      QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
                    )
                    ?.find((s) => s.section_code === sectionCode)?.title ??
                  sectionCode,
                departments: departmentCodes,
              },
            ]
        qc.setQueryData<PlanResponse>(QUERY_KEYS.PM_CYCLE_PLAN(cycleId), {
          ...previous,
          feeders: updatedFeeders,
        })
      }
      return { previous }
    },
    onSuccess: (plan, vars) => {
      // Backend persists and returns the post-update plan now that the field
      // rename has shipped (was `department_codes` on the server, silently
      // dropping our `departments` key). Cache write is safe again; matches
      // the optimistic patch on the happy path.
      // No toast: the only caller is the Sections step's batch save, which
      // reports once for the whole set. Toasting here fired once per section.
      setPlanCache(qc, cycleId, plan)
      // The style lives on the section row, not the feeder map, so patch the
      // sections cache too — otherwise the card falls back to the old style
      // until the next refetch.
      if (vars.writingStyle) {
        qc.setQueryData<CycleReportSection[]>(
          QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
          (sections) =>
            sections?.map((s) =>
              s.section_code === vars.sectionCode
                ? { ...s, writing_style: vars.writingStyle }
                : s,
            ),
        )
      }
    },
    onError: (err: MutationError, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(QUERY_KEYS.PM_CYCLE_PLAN(cycleId), context.previous)
      }
      toast.error(readError(err, "Failed to update feeders"))
    },
  })
}

// The reorder UI hides system sections (e.g. the auto "toc" Table of Contents),
// so the codes it produces are only a SUBSET of the cycle's sections. The backend
// requires the payload to contain EVERY section code exactly once, so fill any
// omitted sections back in, pinning each to its current position (by display_order).
// Returns the complete ordered list of section codes.
function completeReorder(
  qc: ReturnType<typeof useQueryClient>,
  cycleId: string,
  partial: string[],
): string[] {
  const all = qc.getQueryData<CycleReportSection[]>(
    QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
  )
  if (!all || all.length === 0) return partial
  const partialSet = new Set(partial)
  const queue = [...partial]
  const sortedAll = [...all].sort((a, b) => a.display_order - b.display_order)
  // Walk the cycle's full section list in display order: keep each omitted
  // (hidden) section pinned to its slot, and fill the remaining slots with the
  // caller's reordered visible sequence.
  return sortedAll.map((s) =>
    partialSet.has(s.section_code) ? (queue.shift() as string) : s.section_code,
  )
}

export function useReorderSections(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ orderedSectionCodes }: { orderedSectionCodes: string[] }) =>
      pmApi.reorderSections(
        cycleId,
        completeReorder(qc, cycleId, orderedSectionCodes),
      ),
    // Drop must feel instant — reorder the cache immediately, then let the
    // server response (or an error rollback) reconcile.
    onMutate: async ({ orderedSectionCodes }) => {
      await qc.cancelQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      const previous = qc.getQueryData<CycleReportSection[]>(
        QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
      )
      if (previous) {
        // Use the COMPLETE order (incl. hidden sections) so the optimistic
        // update doesn't drop toc/cover from the cache.
        const fullOrder = completeReorder(qc, cycleId, orderedSectionCodes)
        const byCode = new Map(previous.map((s) => [s.section_code, s]))
        const reordered = fullOrder
          .map((code, i) => {
            const s = byCode.get(code)
            return s ? { ...s, display_order: i } : null
          })
          .filter((s): s is CycleReportSection => s !== null)
        qc.setQueryData(QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId), reordered)
      }
      return { previous }
    },
    onSuccess: (sections) => {
      setSectionsCache(qc, cycleId, sections)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
    },
    onError: (err: MutationError, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(
          QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
          context.previous,
        )
      }
      toast.error(readError(err, "Failed to reorder"))
    },
  })
}

export function useAddOptional(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sectionCode }: { sectionCode: string }) =>
      pmApi.addOptionalSection(cycleId, sectionCode),
    onSuccess: (sections) => {
      setSectionsCache(qc, cycleId, sections)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_AVAILABLE_OPTIONAL(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
      toast.success("Section added")
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to add section")),
  })
}

// A section the PM invents, rather than one picked from the catalogue. Same
// cache handling as useAddOptional — the response is the full section list.
export function useAddCustomSection(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      name: string
      feeders: string[]
      mode: "generate" | "extract"
    }) => pmApi.addCustomSection(cycleId, payload),
    onSuccess: (sections) => {
      setSectionsCache(qc, cycleId, sections)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_AVAILABLE_OPTIONAL(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
      toast.success("Section added")
    },
    // No error toast: every failure here is about the name or the departments
    // the PM just typed, and the dialog shows it inline beside that field. A
    // toast in the far corner left them hunting for what to change.
  })
}

/** Shared by every section removal on a cycle, so a card can tell it is being
 *  removed (useIsRemoving) and the list reloads once the last one settles. */
export const REMOVE_SECTION_KEY = (cycleId: string) => ["pm", "cycle", cycleId, "remove-section"]

export function useRemoveOptional(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: REMOVE_SECTION_KEY(cycleId),
    mutationFn: ({
      sectionCode,
      force = false,
    }: {
      sectionCode: string
      force?: boolean
    }) => pmApi.removeOptionalSection(cycleId, sectionCode, force),
    // No success toast: the card disappearing says it.
    onSuccess: (sections) => {
      setSectionsCache(qc, cycleId, sections)
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_AVAILABLE_OPTIONAL(cycleId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_PLAN(cycleId) })
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Failed to remove section")),
    // Two removals in a row can answer out of order, and the earlier answer's
    // list still holds the later section, so it briefly came back. Reload the
    // list once, when the last removal has settled (1 = this one).
    onSettled: () => {
      if (qc.isMutating({ mutationKey: REMOVE_SECTION_KEY(cycleId) }) <= 1) {
        qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      }
    },
  })
}

/** Whether this section's removal is in flight, for its card to fade. */
export function useIsRemoving(cycleId: string, sectionCode: string): boolean {
  const pending = useMutationState({
    filters: { mutationKey: REMOVE_SECTION_KEY(cycleId), status: "pending" },
    select: (m) => (m.state.variables as { sectionCode?: string } | undefined)?.sectionCode,
  })
  return pending.includes(sectionCode)
}
