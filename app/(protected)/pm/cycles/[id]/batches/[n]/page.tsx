"use client"

import { use, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Check, ChevronDown, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { PageLoader } from "@/components/ui/spinner"
import { AiLoadingScreen } from "@/components/report/AiLoadingScreen"
import { FeederPicker, type FeederDepartment } from "@/components/report/FeederPicker"
import { PlanHeader, StepIndicator } from "@/components/report/PlanPageHeader"
import { StylePicker } from "@/components/report/PlanSectionGrid"
import { useAuth } from "@/contexts/AuthContext"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { usePMCycleSections } from "@/hooks/useReportBuilder"
import { pmApi, type BatchesOverview } from "@/lib/api/pm"
import type { ApiError } from "@/lib/api/client"
import { mapWithConcurrency } from "@/lib/concurrency"
import { QUERY_KEYS, SECTION_LAYERS } from "@/lib/constants"
import { THEME_RATIONALE_CODE } from "@/lib/pendingSectionSources"
import { isReportGeneratedSection } from "@/lib/section-filters"
import { cn } from "@/lib/utils"
import type { CycleReportSection, DeliveryMode, WritingStyle } from "@/types"

/* Batch delivery, Batch 2, 3 … N (spark_internal only). Step 1: new sections
   whose departments are approved, and sections written in earlier batches that
   the new departments' data can update; the PM ticks the Batch N pill on each.
   Step 2: what is written from what, the concept message rule, then the AI
   writes the new ones and merges the new data into the updated ones.
   Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-2.md */

// Same pace as Batch 1 and Start Building: 4 at a time, one retry.
const WRITES_AT_ONCE = 4
const RETRY_PAUSE_MS = 5_000

interface CycleForBatch {
  cycle_name?: string
  delivery_mode?: DeliveryMode | null
  concept_messages?: unknown[]
  content_language?: string
}

/** The PM's choices, kept in this browser until "Go ahead" (as on the Batch 1 screen). */
interface BatchDraft {
  newTicked: string[]
  updateTicked: string[]
  /** Sections the client asked to change, picked to be fixed in this batch. */
  fixTicked?: string[]
  links: Record<string, string[]>
  styles: Record<string, WritingStyle>
}

function draftKey(cycleId: string, batchNo: number): string {
  return `batch-draft:${cycleId}:${batchNo}`
}

function readDraft(cycleId: string, batchNo: number): BatchDraft | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(draftKey(cycleId, batchNo))
    return raw ? (JSON.parse(raw) as BatchDraft) : null
  } catch {
    return null
  }
}

function saveDraft(cycleId: string, batchNo: number, draft: BatchDraft): void {
  try {
    window.localStorage.setItem(draftKey(cycleId, batchNo), JSON.stringify(draft))
  } catch {
    // Not kept; the choices still work on screen.
  }
}

function clearDraft(cycleId: string, batchNo: number): void {
  try {
    window.localStorage.removeItem(draftKey(cycleId, batchNo))
  } catch {
    // Nothing to clear.
  }
}

/** AI-written and not Theme Rationale: the sections department data can go into. */
function takesDepartmentData(s: CycleReportSection): boolean {
  return s.mode === "generate" && s.ai_allowed && s.section_code !== THEME_RATIONALE_CODE
}

function isWritten(s: CycleReportSection): boolean {
  return !!s.content?.trim()
}

/** Sections not written yet that this batch can write. */
function newCandidates(sections: CycleReportSection[], batchNo: number): CycleReportSection[] {
  return sections.filter(
    (s) =>
      takesDepartmentData(s) &&
      !isWritten(s) &&
      (s.batch_no == null || s.batch_no === batchNo),
  )
}

/** Sections written in an earlier batch that this batch can update (not the ones the client commented on). */
function updateCandidates(
  sections: CycleReportSection[],
  batchNo: number,
  commented: Set<string>,
): CycleReportSection[] {
  return sections.filter(
    (s) =>
      takesDepartmentData(s) &&
      isWritten(s) &&
      !!s.batch_no &&
      s.batch_no < batchNo &&
      !commented.has(s.section_code),
  )
}

/** The links shown at the start: saved ones for this batch's picks, otherwise the AI's suggestions. */
function startingLinks(
  newOnes: CycleReportSection[],
  updates: CycleReportSection[],
  suggested: Record<string, string[]>,
  batchNo: number,
): Record<string, string[]> {
  const links: Record<string, string[]> = {}
  for (const s of newOnes) {
    const saved = s.batch_no === batchNo ? (s.feeders ?? []) : []
    links[s.section_code] = saved.length > 0 ? saved : (suggested[s.section_code] ?? [])
  }
  for (const s of updates) links[s.section_code] = suggested[s.section_code] ?? []
  return links
}

export default function BatchPage({ params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = use(params)
  const batchNo = Number(n)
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
    (cycle?.delivery_mode !== "batches" || batchNo < 2 || overview?.next_batch_no !== batchNo)

  useEffect(() => {
    if (user && !isSpark) router.replace(`/pm/cycles/${id}`)
    else if (wrongPage) router.replace(`/pm/cycles/${id}`)
  }, [user, isSpark, wrongPage, router, id])

  if (!user || !isSpark || !loaded || wrongPage) return <PageLoader />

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
  const newOnes = newCandidates(shown, batchNo)
  const commentsByCode = new Map(overview.client_changes.map((c) => [c.section_code, c]))
  const updates = updateCandidates(shown, batchNo, new Set(commentsByCode.keys()))
  // Decision 10 (2026-12-09): the client's changes are made in the next batch.
  const fixes = shown.filter((s) => commentsByCode.has(s.section_code))
  const departments: FeederDepartment[] = overview.departments.map((d) => ({
    department_code: d.code,
    department_name: d.name,
  }))
  const deptName = new Map(departments.map((d) => [d.department_code, d.department_name]))
  const isRtl = cycle.content_language === "arabic"

  // The AI's links for the new departments: one call when the screen opens.
  const linksQuery = useQuery({
    queryKey: ["pm", "batch-links", cycleId, batchNo],
    queryFn: () => pmApi.suggestBatchLinks(cycleId, batchNo),
    retry: false,
    staleTime: Infinity,
  })

  const [step, setStep] = useState<1 | 2>(1)
  const [draft, setDraft] = useState<BatchDraft | null>(() => readDraft(cycleId, batchNo))
  // First visit: start from the saved picks and the AI's suggestions once they arrive.
  if (!draft && linksQuery.data) {
    setDraft({
      newTicked: newOnes.filter((s) => s.batch_no === batchNo).map((s) => s.section_code),
      updateTicked: [],
      fixTicked: [],
      links: startingLinks(newOnes, [...updates, ...fixes], linksQuery.data.links, batchNo),
      styles: {},
    })
  }
  useEffect(() => {
    if (draft) saveDraft(cycleId, batchNo, draft)
  }, [cycleId, batchNo, draft])
  const [agreed, setAgreed] = useState(false)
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
    return <LinksLoader />
  }

  const linksOf = (code: string) => draft.links[code] ?? []
  const styleOf = (s: CycleReportSection): WritingStyle | null =>
    draft.styles[s.section_code] ?? s.writing_style ?? null
  const pickedNew = newOnes.filter((s) => draft.newTicked.includes(s.section_code))
  const pickedUpdates = updates.filter((s) => draft.updateTicked.includes(s.section_code))
  const fixTicked = draft.fixTicked ?? []
  const pickedFixes = fixes.filter((s) => fixTicked.includes(s.section_code))
  const problems: string[] = []
  if (pickedNew.length + pickedUpdates.length + pickedFixes.length === 0) {
    problems.push(`Put at least one section in Batch ${batchNo} to continue.`)
  }
  if (pickedNew.some((s) => !styleOf(s))) problems.push("Choose a writing style for every new section.")
  if ([...pickedNew, ...pickedUpdates].some((s) => linksOf(s.section_code).length === 0)) {
    problems.push("Every picked section needs at least one department.")
  }
  const canContinue = problems.length === 0
  const mustAgree = !overview.client_chose_messages

  const toggle = (list: "newTicked" | "updateTicked" | "fixTicked", code: string) => {
    const current = draft[list] ?? []
    const next = current.includes(code) ? current.filter((c) => c !== code) : [...current, code]
    setDraft({ ...draft, [list]: next })
  }
  const setLinks = (code: string, codes: string[]) =>
    setDraft({ ...draft, links: { ...draft.links, [code]: codes } })
  const setStyle = (code: string, style: WritingStyle) =>
    setDraft({ ...draft, styles: { ...draft.styles, [code]: style } })

  const writeBatch = async () => {
    if (progress) return
    // Fixes go through the same update call: the server adds the client's comments.
    const moved = [...pickedUpdates, ...pickedFixes]
    const total = pickedNew.length + moved.length
    setProgress({ done: 0, total, saved: false })
    onWritingChange(true)
    try {
      await pmApi.setBatch(
        cycleId,
        batchNo,
        pickedNew.map((s) => ({
          section_code: s.section_code,
          writing_style: styleOf(s)!,
          departments: linksOf(s.section_code),
        })),
      )
    } catch (err) {
      toast.error((err as ApiError)?.message || `Couldn't save Batch ${batchNo}. Try again.`)
      setProgress(null)
      onWritingChange(false)
      return
    }
    clearDraft(cycleId, batchNo)
    setProgress({ done: 0, total, saved: true })

    let done = 0
    const onWritten = () => {
      done += 1
      setProgress({ done, total, saved: true })
    }
    const failedNew = await withOneRetry(pickedNew, async (s) => {
      await pmApi.generateSection(cycleId, s.section_code)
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
    if (failedNew.length === 0 && failedUpdates.length === 0) toast.success(`Batch ${batchNo} is written.`)
    router.push(`/pm/cycles/${cycleId}/build`)
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <PlanHeader cycleId={cycleId} cycleName={cycle.cycle_name} eyebrow={`Batch ${batchNo}`} right={null} />

      <StepIndicator
        step={step}
        canAdvance={canContinue}
        onStep={(s) => {
          if (s === 1) setStep(1)
          else if (canContinue) setStep(2)
        }}
        labels={[
          { label: "Sections", sublabel: `Choose Batch ${batchNo}` },
          { label: "Consent", sublabel: "What it is written from" },
        ]}
      />

      {step === 1 ? (
        <section className="space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">New sections</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Not written yet. Written from the departments linked to each one, the strategic brief and
              the concept messages. The AI suggested the departments; add or remove them.
            </p>
          </div>
          {newOnes.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Every AI-written section is already written.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {newOnes.map((s, i) => (
                <BatchTile
                  key={s.section_code}
                  index={i}
                  section={s}
                  batchNo={batchNo}
                  picked={draft.newTicked.includes(s.section_code)}
                  onToggle={() => toggle("newTicked", s.section_code)}
                  offLabel={`Not in Batch ${batchNo}`}
                  links={linksOf(s.section_code)}
                  onLinksChange={setLinks}
                  departments={departments}
                  deptName={deptName}
                  isRtl={isRtl}
                  style={
                    <StylePicker
                      section={s}
                      pendingStyle={draft.styles[s.section_code]}
                      onPendingChange={(code, change) => change.writing_style && setStyle(code, change.writing_style)}
                    />
                  }
                />
              ))}
            </div>
          )}

          {fixes.length > 0 && (
            <>
              <div className="pt-2">
                <h2 className="text-lg font-bold text-slate-900">Client asked for changes</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Pick one to fix it in Batch {batchNo}: the AI makes the client&apos;s changes (and adds any
                  department you pick). Sections the client didn&apos;t comment on were approved.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {fixes.map((s, i) => (
                  <BatchTile
                    key={s.section_code}
                    index={i}
                    section={s}
                    batchNo={batchNo}
                    picked={fixTicked.includes(s.section_code)}
                    onToggle={() => toggle("fixTicked", s.section_code)}
                    offLabel="Not fixed yet"
                    onLabel={`Fix in Batch ${batchNo}`}
                    links={linksOf(s.section_code)}
                    onLinksChange={setLinks}
                    departments={
                      takesDepartmentData(s)
                        ? departments.filter((d) => !(s.feeders ?? []).includes(d.department_code))
                        : []
                    }
                    deptName={deptName}
                    isRtl={isRtl}
                    note={`Batch ${s.batch_no} · ${s.mode === "manual" ? "you make these changes in the Report Builder" : "the AI makes these changes"}`}
                    comments={commentsByCode.get(s.section_code)?.comments}
                    departmentsOptional
                  />
                ))}
              </div>
            </>
          )}
          <div className="pt-2">
            <h2 className="text-lg font-bold text-slate-900">Written in earlier batches</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Pick one to update it with the new departments&apos; data: the AI keeps its text and adds
              what the data brings. It moves into Batch {batchNo} and the client reviews it there.
            </p>
          </div>
          {updates.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No section written in an earlier batch can take department data.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {updates.map((s, i) => (
                <BatchTile
                  key={s.section_code}
                  index={i}
                  section={s}
                  batchNo={batchNo}
                  picked={draft.updateTicked.includes(s.section_code)}
                  onToggle={() => toggle("updateTicked", s.section_code)}
                  offLabel="Keep as it is"
                  onLabel={`Update in Batch ${batchNo}`}
                  links={linksOf(s.section_code)}
                  onLinksChange={setLinks}
                  departments={departments.filter((d) => !(s.feeders ?? []).includes(d.department_code))}
                  deptName={deptName}
                  isRtl={isRtl}
                  note={earlierBatchNote(s, overview)}
                />
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
            {!canContinue && <span className="hidden text-xs text-amber-700 sm:block">{problems[0]}</span>}
            <Button
              onClick={() => setStep(2)}
              disabled={!canContinue}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Continue
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </div>
        </section>
      ) : (
        <section className="space-y-5">
          <BatchSummaryCard
            batchNo={batchNo}
            pickedNew={pickedNew}
            pickedUpdates={pickedUpdates}
            pickedFixes={pickedFixes}
            linksOf={linksOf}
            deptName={deptName}
            clientChose={overview.client_chose_messages}
            messageCount={(cycle.concept_messages ?? []).length}
            isRtl={isRtl}
          />
          {mustAgree && (
            <Checkbox
              id="batch-consent"
              checked={agreed}
              onCheckedChange={setAgreed}
              label={`I understand: the client hasn't chosen their concept messages yet, so Batch ${batchNo} uses all concept messages with equal weight.`}
            />
          )}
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
              onClick={writeBatch}
              disabled={mustAgree && !agreed}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              Go ahead: write Batch {batchNo}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/** "In Batch 1 · Approved by client": where an earlier section is now. */
function earlierBatchNote(s: CycleReportSection, overview: BatchesOverview): string {
  const batch = overview.batches.find((b) => b.batch_no === s.batch_no)
  if (batch?.share_status === "approved") return `In Batch ${s.batch_no} · approved by the client, who approves it again`
  if (batch?.share_status === "pending") return `In Batch ${s.batch_no} · with the client`
  return `In Batch ${s.batch_no}`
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

/** One section tile: number, title, layer, departments, optional style, the batch pill. */
function BatchTile({
  index,
  section,
  batchNo,
  picked,
  onToggle,
  offLabel,
  onLabel,
  links,
  onLinksChange,
  departments,
  deptName,
  isRtl,
  style,
  note,
  comments,
  departmentsOptional = false,
}: {
  index: number
  section: CycleReportSection
  batchNo: number
  picked: boolean
  onToggle: () => void
  offLabel: string
  onLabel?: string
  links: string[]
  onLinksChange: (code: string, codes: string[]) => void
  departments: FeederDepartment[]
  deptName: Map<string, string>
  isRtl: boolean
  style?: React.ReactNode
  note?: string
  /** The client's comments, for a section they asked to change. */
  comments?: string[]
  /** A client fix needs no department. */
  departmentsOptional?: boolean
}) {
  const layer = SECTION_LAYERS[section.layer]
  const needsDepartment = picked && links.length === 0 && !departmentsOptional
  return (
    <div
      className={cn(
        "relative rounded-2xl border border-slate-100 bg-white p-5 shadow-sm",
        needsDepartment && "border-amber-200",
      )}
    >
      <div dir={isRtl ? "rtl" : "ltr"} className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold tabular-nums text-slate-500">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1 space-y-2.5">
          <h3 className="text-start text-sm font-semibold leading-snug text-slate-900">{section.title}</h3>
          {note && <p className="text-xs text-slate-500">{note}</p>}
          {comments && comments.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-red-50 p-3 text-xs text-red-900">
              {comments.map((comment, i) => (
                <li key={i}>“{comment}”</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", layer?.color)}>
              {layer?.label ?? section.layer}
            </span>
            {style}
            <button
              type="button"
              onClick={onToggle}
              aria-pressed={picked}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                picked
                  ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
                  : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
              )}
            >
              {picked && <Check className="h-3 w-3" />}
              {picked ? (onLabel ?? `Batch ${batchNo}`) : offLabel}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {links.map((code) => (
              <span key={code} className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700">
                {deptName.get(code) ?? code}
              </span>
            ))}
            {(departments.length > 0 || !departmentsOptional) && (
            <FeederPicker
              sectionCode={section.section_code}
              departments={departments}
              selected={links}
              onFeedersChange={onLinksChange}
            >
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
                  needsDepartment
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                {links.length > 0 ? "Change" : departmentsOptional ? "Add a department (optional)" : "Add a department"}
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
            </FeederPicker>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** What the batch will write or update, and what it is written from. */
function BatchSummaryCard({
  batchNo,
  pickedNew,
  pickedUpdates,
  pickedFixes,
  linksOf,
  deptName,
  clientChose,
  messageCount,
  isRtl,
}: {
  batchNo: number
  pickedNew: CycleReportSection[]
  pickedUpdates: CycleReportSection[]
  pickedFixes: CycleReportSection[]
  linksOf: (code: string) => string[]
  deptName: Map<string, string>
  clientChose: boolean
  messageCount: number
  isRtl: boolean
}) {
  const names = (code: string) => linksOf(code).map((c) => deptName.get(c) ?? c).join(", ")
  return (
    <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">What Batch {batchNo} will write</h2>
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {pickedNew.length + pickedUpdates.length + pickedFixes.length} sections
        </span>
      </div>

      <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-500">Written from</p>
      <p className="mt-1.5 text-sm text-slate-700">
        Each section&apos;s approved department answers, the strategic brief and{" "}
        {clientChose
          ? "the concept messages the client chose, with their lead message first"
          : `all ${messageCount} concept messages with equal weight (the client hasn't chosen yet)`}
        , in the company&apos;s tone.
      </p>

      {pickedNew.length > 0 && (
        <>
          <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">New sections</p>
          <SummaryList sections={pickedNew} detail={names} isRtl={isRtl} />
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
      {pickedFixes.length > 0 && (
        <>
          <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">
            Fixed with the client&apos;s changes
          </p>
          <SummaryList sections={pickedFixes} detail={names} isRtl={isRtl} />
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

function LinksLoader() {
  return (
    <AiLoadingScreen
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
    <AiLoadingScreen
      title={`Writing Batch ${batchNo}`}
      subtitle={
        saved
          ? `Writing ${Math.min(done + 1, total)} of ${total} sections. This can take a few minutes; keep this tab open.`
          : `Saving your Batch ${batchNo} choices.`
      }
      milestones={[`Saving your Batch ${batchNo} choices`, "Writing and updating each section"]}
      activeMilestone={saved ? 1 : 0}
      showProgress={false}
      controlledProgress={percent}
      tips={BATCH_TIPS}
    />
  )
}
