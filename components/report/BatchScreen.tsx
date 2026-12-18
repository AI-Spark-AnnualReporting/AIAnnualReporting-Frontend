"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PageLoader } from "@/components/ui/spinner"
import { AiLoadingOverlay } from "@/components/report/AiLoadingScreen"
import { AddSectionPicker } from "@/components/report/AddSectionPicker"
import { BatchHowTo } from "@/components/report/BatchHowTo"
import { ConceptMessagesUsed } from "@/components/report/ConceptMessagesUsed"
import { BatchSaveStatus } from "@/components/report/BatchSaveStatus"
import { useBatchChoicesAutoSave } from "@/hooks/useBatchChoicesAutoSave"
import { DepartmentCoverage } from "@/components/report/DepartmentCoverage"
import { type FeederDepartment } from "@/components/report/FeederPicker"
import { PlanHeader, StepIndicator } from "@/components/report/PlanPageHeader"
import {
  PlanSectionGrid,
  aiWritesInLaterBatch,
  canBeInBatchOne,
  isDraftedForYou,
} from "@/components/report/PlanSectionGrid"
import { useAuth } from "@/contexts/AuthContext"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { usePMCycleSections } from "@/hooks/useReportBuilder"
import { DRAFT_ONE, pmApi, type BatchesOverview, type ConceptMessage } from "@/lib/api/pm"
import type { AreaOfFocus } from "@/lib/areasOfFocus"
import type { ApiError } from "@/lib/api/client"
import { mapWithConcurrency } from "@/lib/concurrency"
import { QUERY_KEYS } from "@/lib/constants"
import { THEME_RATIONALE_CODE, type PendingSources } from "@/lib/pendingSectionSources"
import { isReportGeneratedSection } from "@/lib/section-filters"
import type { CycleReportSection, DeliveryMode, FeederMapEntry, WritingStyle } from "@/types"

/* Batch delivery, Batch 2, 3 … N (spark_internal only). Step 1 is the Plan
   page's section grid with every plan section (user decision 2026-12-09): the PM
   ticks the Batch N pill on new sections, and "Update in Batch N" on sections
   written in earlier batches (new departments' data; a section the client
   commented on moves in, and the PM makes their changes by hand in the Builder).
   Earlier batches' sections and departments can't
   be removed; new sections can be added.
   Step 2: what is written from what, the concept message rule, then the AI
   writes the new ones and merges the new data into the updated ones.
   Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-2.md

   Draft 1 (batchNo = DRAFT_ONE) uses the same screen for the sections still
   unwritten once every department is in: same steps, same concept message
   rule (plan batch-delivery-stage-3.md, user decision 2026-12-10). */

// Same pace as Batch 1 and Start Building: 4 at a time, one retry.
const WRITES_AT_ONCE = 4
const RETRY_PAUSE_MS = 5_000

interface CycleForBatch {
  cycle_name?: string
  delivery_mode?: DeliveryMode | null
  concept_messages?: ConceptMessage[]
  areas_of_focus?: AreaOfFocus[]
  content_language?: string
}

/**
 * The PM's choices on this screen. Kept on the server and auto-saved (plan
 * batch-choices-server-save.md, user decision 2026-12-10); sections only move
 * into the batch on "Go ahead".
 */
interface BatchDraft {
  /** Sections in this batch: new ones and earlier ones to update. */
  ticked: string[]
  links: Record<string, string[]>
  styles: Record<string, WritingStyle>
}

function isWritten(s: CycleReportSection): boolean {
  return !!s.content?.trim()
}

type BatchKind = "new" | "earlier"

/** An earlier batch's section this batch can update. */
function canBeUpdated(s: CycleReportSection, commented: Set<string>): boolean {
  if (s.mode === "generate" || s.mode === "analyze") return true
  return isDraftedForYou(s) || commented.has(s.section_code)
}

/**
 * How this batch can take each section: "new" (not written yet, written from
 * its departments) or "earlier" (written in an earlier batch, updated with
 * new departments' data; the client's changes are made by hand). Any AI-written section can
 * be updated, Theme Rationale too, and so can the Chairman's Statement, the
 * CEO's Review and About the Company (user decision 2026-12-09).
 */
function batchKinds(
  sections: CycleReportSection[],
  batchNo: number,
  commented: Set<string>,
): Record<string, BatchKind> {
  const kinds: Record<string, BatchKind> = {}
  // Draft 1: every unwritten section is new; written ones are edited in the Builder.
  if (batchNo === DRAFT_ONE) {
    for (const s of sections) {
      if (!isWritten(s) && canBeInBatchOne(s)) kinds[s.section_code] = "new"
    }
    return kinds
  }
  for (const s of sections) {
    const inNoOtherBatch = s.batch_no == null || s.batch_no === batchNo
    const inEarlierBatch = !!s.batch_no && s.batch_no < batchNo
    // Any section not written yet can be new in this batch, except the ones
    // made automatically (user decision 2026-12-10).
    if (!isWritten(s) && canBeInBatchOne(s) && inNoOtherBatch) {
      kinds[s.section_code] = "new"
    } else if (isWritten(s) && inEarlierBatch && canBeUpdated(s, commented)) {
      kinds[s.section_code] = "earlier"
    }
  }
  return kinds
}

/** The links shown at the start: a new section's saved departments, otherwise the AI's suggestions. */
function startingLinks(
  sections: CycleReportSection[],
  kinds: Record<string, BatchKind>,
  suggested: Record<string, string[]>,
): Record<string, string[]> {
  const links: Record<string, string[]> = {}
  for (const s of sections) {
    const kind = kinds[s.section_code]
    if (!kind) continue
    const saved = kind === "new" ? (s.feeders ?? []) : []
    links[s.section_code] = saved.length > 0 ? saved : (suggested[s.section_code] ?? [])
  }
  return links
}

/** The name shown for this screen: "Batch N", or "Draft 1". */
export function batchLabel(batchNo: number): string {
  return batchNo === DRAFT_ONE ? "Draft 1" : `Batch ${batchNo}`
}

/** Whether this screen can be open now: the next batch, or Draft 1 once started. */
function isRightScreen(batchNo: number, overview: BatchesOverview): boolean {
  const stage = overview.full_report?.stage
  if (batchNo === DRAFT_ONE) return stage === "draft"
  // The batches close once Draft 1 starts.
  if (stage === "draft" || stage === "approved") return false
  return batchNo >= 2 && overview.next_batch_no === batchNo
}

export function BatchScreen({ id, batchNo }: { id: string; batchNo: number }) {
  const router = useRouter()
  const { user } = useAuth()
  const isSpark = user?.role === "spark_internal"
  const dashboard = usePMCycleDashboard(id)
  const sectionsQuery = usePMCycleSections(id)
  const overviewQuery = useQuery({
    queryKey: ["pm", "batches", id],
    queryFn: () => pmApi.getBatches(id),
    enabled: isSpark,
  })
  // True while writing: sections reload meanwhile and must not send the PM away.
  const [writing, setWriting] = useState(false)

  const cycle = (dashboard.data as { cycle?: CycleForBatch } | undefined)?.cycle
  const overview = overviewQuery.data
  const loaded = !!cycle && !!sectionsQuery.data && !!overview
  const wrongPage =
    loaded &&
    !writing &&
    (cycle?.delivery_mode !== "batches" || !overview || !isRightScreen(batchNo, overview))

  // Draft 1 with no empty section left for the AI: the PM fills the rest in
  // the Builder, so go straight there (user 2026-12-10).
  const nothingToWrite =
    loaded && !writing && batchNo === DRAFT_ONE && (overview?.full_report?.to_write ?? 0) === 0

  useEffect(() => {
    if (user && !isSpark) router.replace(`/pm/cycles/${id}`)
    else if (wrongPage) router.replace(`/pm/cycles/${id}`)
    else if (nothingToWrite) router.replace(`/pm/cycles/${id}/build`)
  }, [user, isSpark, wrongPage, nothingToWrite, router, id])

  if (!user || !isSpark || !loaded || wrongPage || nothingToWrite) return <PageLoader />

  return (
    <BatchSteps
      cycleId={id}
      batchNo={batchNo}
      cycle={cycle}
      sections={sectionsQuery.data ?? []}
      overview={overview}
      onWritingChange={setWriting}
    />
  )
}

function BatchSteps({
  cycleId,
  batchNo,
  cycle,
  sections,
  overview,
  onWritingChange,
}: {
  cycleId: string
  batchNo: number
  cycle: CycleForBatch
  sections: CycleReportSection[]
  overview: BatchesOverview
  onWritingChange: (writing: boolean) => void
}) {
  const router = useRouter()
  const qc = useQueryClient()
  const shown = [...sections]
    .filter((s) => !isReportGeneratedSection(s))
    .sort((a, b) => a.display_order - b.display_order)
  // Decision 10 (2026-12-09): a section the client commented on can move into
  // this batch with no department; the PM makes their changes by hand in the
  // Builder (the AI never applies them). The comments are read there.
  const commented = new Set(overview.client_changes.map((c) => c.section_code))
  const kinds = batchKinds(shown, batchNo, commented)
  const label = batchLabel(batchNo)
  const isRtl = cycle.content_language === "arabic"

  // The batch's saved choices. The first call for a batch freezes the approved
  // departments and saves the AI's links; later calls return what was saved
  // and don't ask the AI again (user decision 2026-12-10).
  // Saved choices are read first, so the AI loader shows only when the AI
  // really links (the first visit), not on every reopen (bug 2026-12-10).
  const [askingAi, setAskingAi] = useState(false)
  const linksQuery = useQuery({
    queryKey: ["pm", "batch-choices", cycleId, batchNo],
    queryFn: async () => {
      const savedChoices = await pmApi.getBatchChoices(cycleId, batchNo)
      if (savedChoices) return savedChoices
      setAskingAi(true)
      return pmApi.startBatchChoices(cycleId, batchNo)
    },
    retry: false,
    staleTime: Infinity,
    // Dropped when the screen closes, so coming back always loads the latest
    // saved choices (a cached copy would be shown, then auto-saved over them).
    gcTime: 0,
  })
  const saved = linksQuery.data

  // Departments this batch can use: those frozen when it started, plus any
  // already used by a section (shown by name). A department approved later
  // waits for the next batch.
  const usedCodes = new Set(shown.flatMap((s) => s.feeders ?? []))
  const departments: FeederDepartment[] = overview.departments
    .filter((d) => (saved?.departments ?? []).includes(d.code) || usedCodes.has(d.code))
    .map((d) => ({ department_code: d.code, department_name: d.name }))
  const deptName = new Map(departments.map((d) => [d.department_code, d.department_name]))

  const [step, setStep] = useState<1 | 2>(1)
  const [draft, setDraft] = useState<BatchDraft | null>(null)
  // Once loaded: start from the saved choices (the AI's links the first time).
  if (!draft && saved) {
    setDraft({
      ticked:
        saved.sections.length > 0
          ? saved.sections
          : shown.filter((s) => kinds[s.section_code] === "new" && s.batch_no === batchNo).map((s) => s.section_code),
      links: startingLinks(shown, kinds, saved.links),
      styles: saved.styles,
    })
  }
  const save = useBatchChoicesAutoSave(
    cycleId,
    batchNo,
    draft ? { sections: draft.ticked, links: draft.links, styles: draft.styles } : null,
  )
  // Nothing moves forward half-saved (user decision 2026-12-10).
  const allSaved = save.status === "saved"
  // The consent pop-up on "Go ahead" (user 2026-12-10: a pop-up, not a checkbox).
  const [confirming, setConfirming] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; saved: boolean } | null>(null)

  if (progress) {
    return (
      <WritingLoader batchNo={batchNo} done={progress.done} total={progress.total} saved={progress.saved} />
    )
  }
  if (!draft) {
    if (linksQuery.isError) {
      return (
        <div className="mx-auto mt-16 max-w-md space-y-3 text-center">
          <p className="text-sm text-slate-600">
            {linksQuery.error?.message || "The AI couldn't suggest the department links."}
          </p>
          <Button variant="outline" onClick={() => linksQuery.refetch()}>
            Try again
          </Button>
        </div>
      )
    }
    return askingAi ? <LinksLoader batchNo={batchNo} /> : <PageLoader />
  }

  // A section added on this screen has no entry yet: a new one starts from its own departments.
  const linksOf = (code: string): string[] => {
    const saved = draft.links[code]
    if (saved) return saved
    if (kinds[code] !== "new") return []
    return shown.find((s) => s.section_code === code)?.feeders ?? []
  }
  const styleOf = (s: CycleReportSection): WritingStyle | null =>
    draft.styles[s.section_code] ?? s.writing_style ?? null
  const picked = shown.filter((s) => kinds[s.section_code] && draft.ticked.includes(s.section_code))
  const pickedNew = picked.filter((s) => kinds[s.section_code] === "new")
  // New sections the AI writes (or analyses); the PM fills the rest in the Builder.
  const pickedAi = pickedNew.filter(aiWritesInLaterBatch)
  const pickedByPm = pickedNew.filter((s) => !aiWritesInLaterBatch(s))
  const pickedEarlier = picked.filter((s) => kinds[s.section_code] === "earlier")
  const pickedUpdates = pickedEarlier.filter((s) => !commented.has(s.section_code))
  const pickedFixes = pickedEarlier.filter((s) => commented.has(s.section_code))
  const problems: string[] = []
  if (picked.length === 0) problems.push(`Put at least one section in ${label} to continue.`)
  if (pickedAi.some((s) => !styleOf(s))) problems.push("Choose a writing style for every new section.")
  // Theme Rationale is written from the theme, so it needs no department.
  const needDepartment = [...pickedAi.filter((s) => s.section_code !== THEME_RATIONALE_CODE), ...pickedUpdates]
  if (needDepartment.some((s) => linksOf(s.section_code).length === 0)) {
    problems.push("Every picked section needs at least one department.")
  }
  const canContinue = problems.length === 0 && allSaved
  const mustAgree = !overview.client_chose_messages

  const toggle = (code: string) => {
    const next = draft.ticked.includes(code) ? draft.ticked.filter((c) => c !== code) : [...draft.ticked, code]
    setDraft({ ...draft, ticked: next })
  }
  const setLinks = (code: string, codes: string[]) =>
    setDraft({ ...draft, links: { ...draft.links, [code]: codes } })

  // The grid's inputs, as on the Plan page: each section's departments (saved,
  // plus those picked here for a section in this batch, so the coverage strip
  // counts them), and the writing styles picked here.
  const feeders: FeederMapEntry[] = shown.map((s) => {
    const codes = [...(s.feeders ?? [])]
    if (draft.ticked.includes(s.section_code)) {
      for (const code of linksOf(s.section_code)) if (!codes.includes(code)) codes.push(code)
    }
    return { section_code: s.section_code, title: s.title, departments: codes, mode: s.mode }
  })
  const pending: PendingSources = {}
  for (const [code, style] of Object.entries(draft.styles)) pending[code] = { writing_style: style }
  // New departments the AI linked to no section: told on the page (user 2026-12-10).
  // New = frozen for this batch and used by no section yet.
  const newCodes = (saved?.departments ?? []).filter((code) => !usedCodes.has(code))
  const unlinkedNames = newCodes
    .filter((code) => !Object.values(saved?.links ?? {}).some((codes) => codes.includes(code)))
    .map((code) => deptName.get(code) ?? code)
  const linksForGrid: Record<string, string[]> = {}
  for (const code of Object.keys(kinds)) linksForGrid[code] = linksOf(code)

  const writeBatch = async () => {
    if (progress) return
    // Fixes go through the same update call: the server adds the client's comments.
    const moved = [...pickedUpdates, ...pickedFixes]
    const total = pickedAi.length + moved.length
    setProgress({ done: 0, total, saved: false })
    onWritingChange(true)
    try {
      await pmApi.setBatch(
        cycleId,
        batchNo,
        pickedNew.map((s) =>
          aiWritesInLaterBatch(s)
            ? { section_code: s.section_code, writing_style: styleOf(s)!, departments: linksOf(s.section_code) }
            : { section_code: s.section_code },
        ),
      )
    } catch (err) {
      toast.error((err as ApiError)?.message || `Couldn't save ${label}. Try again.`)
      setProgress(null)
      onWritingChange(false)
      return
    }
    setProgress({ done: 0, total, saved: true })

    let done = 0
    const onWritten = () => {
      done += 1
      setProgress({ done, total, saved: true })
    }
    const failedNew = await withOneRetry(pickedAi, async (s) => {
      // An Analyze section is analysed from its departments, as "Re-analyse" does in the Builder.
      if (s.mode === "analyze") await pmApi.runAnalysis(cycleId, s.section_code)
      else await pmApi.generateSection(cycleId, s.section_code)
      onWritten()
    })
    const failedUpdates = await withOneRetry(moved, async (s) => {
      await pmApi.updateIntoBatch(cycleId, batchNo, s.section_code, linksOf(s.section_code))
      onWritten()
    })

    await qc.refetchQueries({ queryKey: QUERY_KEYS.BUILD_READINESS(cycleId) })
    qc.invalidateQueries({ queryKey: ["pm", "cycle", cycleId] })
    qc.invalidateQueries({ queryKey: ["pm", "batches", cycleId] })
    if (failedNew.length > 0) {
      const names = failedNew.map((s) => s.title).join(", ")
      toast.warning(`Couldn't write: ${names}. Use Regenerate on each in the Report Builder.`, {
        duration: Infinity,
      })
    }
    if (failedUpdates.length > 0) {
      const names = failedUpdates.map((s) => s.title).join(", ")
      toast.warning(`Couldn't update: ${names}. They stay as they were; pick them in the next batch.`, {
        duration: Infinity,
      })
    }
    if (failedNew.length === 0 && failedUpdates.length === 0) toast.success(`${label} is written.`)
    router.push(`/pm/cycles/${cycleId}/build`)
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <PlanHeader cycleId={cycleId} cycleName={cycle.cycle_name} eyebrow={label} right={null} />

      <StepIndicator
        step={step}
        canAdvance={canContinue}
        onStep={(s) => {
          if (s === 1) setStep(1)
          else if (canContinue) setStep(2)
        }}
        labels={[
          { label: "Sections", sublabel: `Choose ${label}` },
          { label: "Consent", sublabel: "What it is written from" },
        ]}
      />

      {step === 1 ? (
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Report sections</h2>
            </div>
            <div className="shrink-0 text-sm tabular-nums text-slate-400">
              {shown.length} total
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                {picked.length} in {label}
              </span>
              <span className="ml-3">
                <BatchSaveStatus save={save} />
              </span>
            </div>
          </div>

          <BatchHowTo
            title={`How to fill ${label}`}
            steps={[
              <>Click <b>&quot;+ Add to {label}&quot;</b> on a new section, or <b>&quot;+ Update in {label}&quot;</b> on an earlier one, to put it in {label}.</>,
              <>AI-written and Analyze sections: pick a department (<b>&quot;Needs a source&quot;</b>) and a writing style.</>,
              <>Other sections need no picks: you fill them in the Report Builder.</>,
              batchNo === DRAFT_ONE ? null : <>
                A section from an earlier batch: click <b>&quot;Update in Batch {batchNo}&quot;</b> to add new
                department data. If the client commented on it, no department is needed: you make their changes in
                the Report Builder. Earlier batches&apos; sections and departments can&apos;t be removed.
              </>,
            ].filter(Boolean)}
          />
          {unlinkedNames.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              The AI didn&apos;t find a section for {unlinkedNames.join(", ")}. Pick its sections yourself: click
              &quot;Needs a source&quot; on a section and choose the department.
            </p>
          )}

          <DepartmentCoverage departments={departments} feeders={feeders} isRtl={isRtl} />

          <PlanSectionGrid
            cycleId={cycleId}
            sections={shown}
            feeders={feeders}
            departments={departments}
            onPendingChange={(code, change) => {
              const style = change.writing_style
              if (style) setDraft({ ...draft, styles: { ...draft.styles, [code]: style } })
            }}
            pending={pending}
            isRtl={isRtl}
            laterBatch={{
              batchNo,
              label,
              codes: draft.ticked,
              onToggle: toggle,
              kinds,
              links: linksForGrid,
              onLinksChange: setLinks,
              departmentsOptional: [...commented],
            }}
          />

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <AddSectionPicker cycleId={cycleId} departments={departments} />
            <div className="flex items-center gap-3">
              {problems.length > 0 ? (
                <span className="hidden text-xs text-amber-700 sm:block">{problems[0]}</span>
              ) : (
                !allSaved && <BatchSaveStatus save={save} />
              )}
              <Button
                onClick={() => setStep(2)}
                disabled={!canContinue}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Continue
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-5">
          <BatchSummaryCard
            batchNo={batchNo}
            pickedNew={pickedAi}
            pickedByPm={pickedByPm}
            // Commented sections are listed with the updates (no separate group, user 2026-12-10).
            pickedUpdates={pickedEarlier}
            linksOf={linksOf}
            deptName={deptName}
            clientChose={overview.client_chose_messages}
            awaitingApproval={!!overview.messages_awaiting_approval}
            cycleId={cycleId}
            messageCount={(cycle.concept_messages ?? []).length}
            isRtl={isRtl}
          />
          <ConceptMessagesUsed
            areas={cycle.areas_of_focus ?? []}
            messages={cycle.concept_messages ?? []}
            clientChose={overview.client_chose_messages}
            isRtl={isRtl}
          />
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={`Write ${label}?`}
            description={messagesConsentText(batchNo, overview)}
            confirmLabel={`Yes, write ${label}`}
            variant="default"
            onConfirm={() => {
              setConfirming(false)
              writeBatch()
            }}
          />
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <Button
              variant="outline"
              onClick={() => setStep(1)}
              className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to sections
            </Button>
            <Button
              // Once the client chose their messages there is nothing to agree to.
              onClick={() => (mustAgree ? setConfirming(true) : writeBatch())}
              disabled={!allSaved}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              Go ahead: write {label}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/**
 * Run `fn` on each section, 4 at a time, then once more on the failed ones
 * after a short pause. Returns the sections that still failed.
 */
async function withOneRetry(
  sections: CycleReportSection[],
  fn: (s: CycleReportSection) => Promise<void>,
): Promise<CycleReportSection[]> {
  const failedFirst = await runEachOnce(sections, fn)
  if (failedFirst.length === 0) return []
  await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS))
  return runEachOnce(failedFirst, fn)
}

/** Run `fn` on each section once, 4 at a time. Returns the ones that failed. */
async function runEachOnce(
  sections: CycleReportSection[],
  fn: (s: CycleReportSection) => Promise<void>,
): Promise<CycleReportSection[]> {
  const results = await mapWithConcurrency(sections, WRITES_AT_ONCE, fn)
  const failed: CycleReportSection[] = []
  results.forEach((result, index) => {
    if (result.status === "rejected") failed.push(sections[index])
  })
  return failed
}

/** What the batch will write or update, and what it is written from. */
function BatchSummaryCard({
  batchNo,
  pickedNew,
  pickedByPm,
  pickedUpdates,
  linksOf,
  deptName,
  clientChose,
  messageCount,
  awaitingApproval,
  cycleId,
  isRtl,
}: {
  batchNo: number
  pickedNew: CycleReportSection[]
  pickedByPm: CycleReportSection[]
  pickedUpdates: CycleReportSection[]
  linksOf: (code: string) => string[]
  deptName: Map<string, string>
  clientChose: boolean
  messageCount: number
  /** The client sent their choices; Spark hasn't approved them yet. */
  awaitingApproval: boolean
  cycleId: string
  isRtl: boolean
}) {
  const names = (code: string) => linksOf(code).map((c) => deptName.get(c) ?? c).join(", ")
  return (
    <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">What {batchLabel(batchNo)} will write</h2>
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {pickedNew.length + pickedByPm.length + pickedUpdates.length} sections
        </span>
      </div>

      <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-500">Written from</p>
      <p className="mt-1.5 text-sm text-slate-700">
        Each section&apos;s approved department answers, the strategic brief and{" "}
        {clientChose
          ? "the concept messages the client chose, with their Primary message first"
          : `all ${messageCount} concept messages with equal weight (the client hasn't chosen yet)`}
        , in the company&apos;s tone.
      </p>
      {awaitingApproval && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-xs text-indigo-900">
            The client sent their concept message choices, but they aren&apos;t approved yet. Approve them first
            if {batchLabel(batchNo)} should use their Primary message.
          </p>
          <Link
            href={`/pm/cycles/${cycleId}/kickoff/concept`}
            className="whitespace-nowrap text-xs font-semibold text-indigo-700 hover:underline"
          >
            Review the client&apos;s response →
          </Link>
        </div>
      )}

      {pickedNew.length > 0 && (
        <>
          <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">New sections</p>
          <SummaryList sections={pickedNew} detail={names} isRtl={isRtl} />
        </>
      )}
      {pickedByPm.length > 0 && (
        <>
          <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">
            You fill these in the Report Builder
          </p>
          <SummaryList sections={pickedByPm} detail={() => ""} isRtl={isRtl} />
        </>
      )}
      {pickedUpdates.length > 0 && (
        <>
          <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">
            Updated with new department data (their text is kept)
          </p>
          <SummaryList sections={pickedUpdates} detail={names} isRtl={isRtl} />
        </>
      )}
    </div>
  )
}

function SummaryList({
  sections,
  detail,
  isRtl,
}: {
  sections: CycleReportSection[]
  detail: (code: string) => string
  isRtl: boolean
}) {
  return (
    <ol className="mt-2 grid gap-2 sm:grid-cols-2">
      {sections.map((s) => (
        <li
          key={s.section_code}
          dir={isRtl ? "rtl" : undefined}
          className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
        >
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{s.title}</span>
          <span className="shrink-0 truncate text-[11px] font-medium text-sky-700">{detail(s.section_code)}</span>
        </li>
      ))}
    </ol>
  )
}

const BATCH_TIPS = [
  "New sections are written from their approved department answers, the brief and the concept messages.",
  "Updated sections keep their text; the AI adds only what the new department data brings.",
  "Every section can still be edited and refined in the Report Builder.",
]

/** The Go ahead pop-up's line on concept messages: what Batch N really uses. */
export function messagesConsentText(batchNo: number, overview: BatchesOverview): string {
  const label = batchLabel(batchNo)
  if (overview.client_chose_messages) {
    return `${label} uses the concept messages the client chose, with their Primary message first.`
  }
  if (overview.messages_awaiting_approval) {
    return `The client sent their concept message choices, but they aren't approved yet, so ${label} uses all concept messages with equal weight. To use their choices, cancel and approve them first.`
  }
  return `The client hasn't chosen their concept messages yet, so ${label} uses all concept messages with equal weight.`
}

const DRAFT_ONE_TIPS = [
  "Draft 1 writes the sections still empty, from their approved department answers, the brief and the concept messages.",
  "Every section can still be edited in the Report Builder.",
  "Once Draft 1 is ready, assemble the whole report and share it with the client.",
]

/** The tips for this screen: Draft 1's own, or the batches'. */
function tipsFor(batchNo: number): string[] {
  return batchNo === DRAFT_ONE ? DRAFT_ONE_TIPS : BATCH_TIPS
}

function LinksLoader({ batchNo }: { batchNo: number }) {
  // Draft 1 links the empty sections; no department is new (user 2026-12-10).
  if (batchNo === DRAFT_ONE) {
    return (
      <AiLoadingOverlay
        title="Preparing Draft 1"
        subtitle="Finding which departments each empty section is written from."
        milestones={["Reading the department answers", "Matching each empty section to its departments"]}
        indeterminate
        showProgress={false}
        tips={DRAFT_ONE_TIPS}
      />
    )
  }
  return (
    <AiLoadingOverlay
      title="Linking the new departments"
      subtitle="Finding which sections each newly approved department belongs to."
      milestones={["Reading the department answers", "Matching them to sections"]}
      indeterminate
      showProgress={false}
      tips={BATCH_TIPS}
    />
  )
}

function WritingLoader({
  batchNo,
  done,
  total,
  saved,
}: {
  batchNo: number
  done: number
  total: number
  saved: boolean
}) {
  const percent = total > 0 ? Math.min(99, Math.round((done / total) * 100)) : 0
  return (
    <AiLoadingOverlay
      title={`Writing ${batchLabel(batchNo)}`}
      subtitle={
        !saved
          ? `Saving your ${batchLabel(batchNo)} choices.`
          : total === 0
            // Every chosen section is one the PM fills in, so nothing is written.
            ? "No sections need AI writing — opening the Builder…"
            : `Writing ${Math.min(done + 1, total)} of ${total} sections. This can take a few minutes; keep this tab open.`
      }
      milestones={[`Saving your ${batchLabel(batchNo)} choices`, "Writing and updating each section"]}
      activeMilestone={saved ? 1 : 0}
      showProgress={false}
      controlledProgress={percent}
      tips={tipsFor(batchNo)}
    />
  )
}
