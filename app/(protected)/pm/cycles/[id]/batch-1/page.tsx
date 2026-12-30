"use client"

import { use, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PageLoader } from "@/components/ui/spinner"
import { AddSectionPicker } from "@/components/report/AddSectionPicker"
import { BatchHowTo } from "@/components/report/BatchHowTo"
import { ConceptMessagesUsed } from "@/components/report/ConceptMessagesUsed"
import { BatchSaveStatus } from "@/components/report/BatchSaveStatus"
import { useBatchChoicesAutoSave } from "@/hooks/useBatchChoicesAutoSave"
import { AiLoadingOverlay } from "@/components/report/AiLoadingScreen"
import { PlanHeader, StepIndicator } from "@/components/report/PlanPageHeader"
import { SuggestedThemesEditor } from "@/components/report/SuggestedThemesEditor"
import {
  PlanSectionGrid,
  WRITING_STYLES,
  aiWritesInBatchOne,
  canBeInBatchOne,
  isDraftedForYou,
} from "@/components/report/PlanSectionGrid"
import { useAuth } from "@/contexts/AuthContext"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useBaseTextUpload, useBatchOneBaseTexts, usePMCycleSections } from "@/hooks/useReportBuilder"
import { BaseTextPanel, baseTextError } from "@/components/report/BaseTextPanel"
import { cn } from "@/lib/utils"
import {
  pmApi,
  type BaseTextStatus,
  type BatchChoices,
  type BatchOneSource,
  type ConceptMessage,
  type SuggestedTheme,
} from "@/lib/api/pm"
import type { ApiError } from "@/lib/api/client"
import type { AreaOfFocus } from "@/lib/areasOfFocus"
import { mapWithConcurrency } from "@/lib/concurrency"
import { QUERY_KEYS } from "@/lib/constants"
import { THEME_RATIONALE_CODE, type PendingSources } from "@/lib/pendingSectionSources"
import { isReportGeneratedSection } from "@/lib/section-filters"
import type { CycleReportSection, DeliveryMode, WritingStyle } from "@/types"

/* Batch delivery, Batch 1 (spark_internal only). Looks exactly like the Plan
   page. Step 1: the Plan page's section tiles, plus a Batch 1 pill on the
   AI-written ones; pick how each Batch 1 section is written. Step 2: confirm they are
   written from the strategic brief and EVERY concept message (no Primary /
   Secondary), then the AI writes them and the Report Builder opens.
   Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-1.md */

// Same pace as Start Building on the Plan page: 4 at a time, one retry.
const SECTION_WRITES_AT_ONCE = 4
const RETRY_PAUSE_MS = 5_000

interface DashboardForBatchOne {
  cycle?: CycleForBatchOne
  departments?: Array<{ department_code: string; department_name: string }>
}

interface CycleForBatchOne {
  cycle_name?: string
  delivery_mode?: DeliveryMode | null
  kickoff_brief?: string | null
  areas_of_focus?: AreaOfFocus[]
  concept_messages?: ConceptMessage[]
  suggested_themes?: SuggestedTheme[]
  content_language?: string
}

/** The report's sections in report order, as the Plan page lists them. */
function reportSections(sections: CycleReportSection[]): CycleReportSection[] {
  const shown = sections.filter((s) => !isReportGeneratedSection(s))
  return [...shown].sort((a, b) => a.display_order - b.display_order)
}

/**
 * True once Batch 1 has been written: a section in any batch has text. Any
 * batch, because every Batch 1 section may since have moved into a later
 * batch (bug found 2026-12-10). Same rule as the server.
 */
function batchOneStarted(sections: CycleReportSection[]): boolean {
  return sections.some((s) => !!s.batch_no && !!s.content?.trim())
}

/** Ticked at the start: what was saved before, or Theme Rationale. */
function initialTicks(candidates: CycleReportSection[]): string[] {
  const saved = candidates.filter((s) => s.batch_no === 1).map((s) => s.section_code)
  if (saved.length > 0) return saved
  return candidates.some((s) => s.section_code === THEME_RATIONALE_CODE) ? [THEME_RATIONALE_CODE] : []
}

export default function BatchOnePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const { user } = useAuth()
  const isSpark = user?.role === "spark_internal"
  const dashboard = usePMCycleDashboard(id)
  const sectionsQuery = usePMCycleSections(id)

  // True while the AI writes Batch 1. The sections reload meanwhile (e.g. on
  // coming back to the tab) and the first one written would otherwise count
  // as "already written" and jump to the Builder mid-write.
  const [writing, setWriting] = useState(false)

  const dashboardData = dashboard.data as DashboardForBatchOne | undefined
  const cycle = dashboardData?.cycle
  const sections = sectionsQuery.data ?? []
  // The PM's choices saved on the server (plan batch-choices-server-save.md);
  // null before the first change. An error (e.g. not a batches cycle) counts as none.
  const choicesQuery = useQuery({
    queryKey: ["pm", "batch-choices", id, 1],
    queryFn: () => pmApi.getBatchChoices(id, 1),
    enabled: isSpark,
    retry: false,
    staleTime: Infinity,
    // Dropped when the screen closes, so coming back always loads the latest
    // saved choices (a cached copy would be shown, then auto-saved over them).
    gcTime: 0,
  })
  const loaded = !!cycle && !!sectionsQuery.data && choicesQuery.isFetched
  const notBatches = loaded && !writing && cycle?.delivery_mode !== "batches"
  const alreadyWritten = loaded && !writing && batchOneStarted(sections)

  useEffect(() => {
    if (user && !isSpark) router.replace(`/pm/cycles/${id}`)
    else if (notBatches) router.replace(`/pm/cycles/${id}/kickoff/done`)
    else if (alreadyWritten) router.replace(`/pm/cycles/${id}/build`)
  }, [user, isSpark, notBatches, alreadyWritten, router, id])

  if (!user || !isSpark || !loaded || notBatches || alreadyWritten) return <PageLoader />

  return (
    <BatchOneSteps
      cycleId={id}
      cycle={cycle}
      sections={sections}
      savedChoices={choicesQuery.data ?? null}
      departments={dashboardData?.departments ?? []}
      onWritingChange={setWriting}
    />
  )
}

function BatchOneSteps({
  cycleId,
  cycle,
  sections,
  savedChoices,
  departments,
  onWritingChange,
}: {
  cycleId: string
  cycle: CycleForBatchOne
  sections: CycleReportSection[]
  savedChoices: BatchChoices | null
  departments: Array<{ department_code: string; department_name: string }>
  onWritingChange: (writing: boolean) => void
}) {
  const router = useRouter()
  const qc = useQueryClient()
  const shown = reportSections(sections)
  const candidates = shown.filter(canBeInBatchOne)
  const [step, setStep] = useState<1 | 2>(1)
  const [ticked, setTicked] = useState<string[]>(
    () => savedChoices?.sections ?? initialTicks(candidates),
  )

  // A section the PM adds on this screen goes straight into Batch 1. Done while
  // rendering (React's "adjust state when props change"), not in an effect, so
  // the new tile never shows "Not in Batch 1" first.
  const candidateCodes = candidates.map((s) => s.section_code)
  const [knownCodes, setKnownCodes] = useState<string[]>(candidateCodes)
  const addedCodes = candidateCodes.filter((code) => !knownCodes.includes(code))
  if (addedCodes.length > 0) {
    setKnownCodes(candidateCodes)
    setTicked((prev) => [...prev, ...addedCodes.filter((code) => !prev.includes(code))])
  }
  const [styles, setStyles] = useState<Record<string, WritingStyle>>(
    () => savedChoices?.styles ?? {},
  )
  // "Choose source" on the "Draft it for me" sections (plan batch-one-source-dropdown.md).
  const [sources, setSources] = useState<Record<string, BatchOneSource>>(
    () => savedChoices?.sources ?? {},
  )
  // Auto-saved on the server; nothing moves forward half-saved (user decision 2026-12-10).
  const save = useBatchChoicesAutoSave(cycleId, 1, { sections: ticked, links: {}, styles, sources })
  const allSaved = save.status === "saved"
  // The consent box before "Go ahead" (Stage 1 wording: the client has not
  // chosen its concept messages yet).
  // The consent pop-up on "Go ahead" (user 2026-12-10: a pop-up, not a checkbox).
  const [confirming, setConfirming] = useState(false)
  // True while a theme edit is saving (or failed), so "Go ahead" waits for it.
  const [themesBusy, setThemesBusy] = useState(false)

  // Suggested themes: made once by the Strategist the first time the consent
  // step opens on a cycle with none. The server returns existing themes
  // unchanged, so a repeat call never replaces the PM's edits.
  const savedThemes = cycle.suggested_themes ?? []
  const themesQuery = useQuery({
    queryKey: ["pm", "batch-one-themes", cycleId],
    queryFn: async () => {
      const themes = await pmApi.makeBatchOneThemes(cycleId)
      await qc.invalidateQueries({ queryKey: ["pm", "cycle", cycleId] })
      return themes
    },
    enabled: step === 2 && savedThemes.length === 0,
    retry: false,
    staleTime: Infinity,
  })
  const themes = savedThemes.length > 0 ? savedThemes : (themesQuery.data ?? [])

  const [progress, setProgress] = useState<{
    done: number
    total: number
    saved: boolean
  } | null>(null)

  const styleOf = (s: CycleReportSection): WritingStyle | null =>
    styles[s.section_code] ?? s.writing_style ?? null
  const tickedSections = candidates.filter((s) => ticked.includes(s.section_code))
  const sourceOf = (s: CycleReportSection): BatchOneSource | undefined => sources[s.section_code]
  // A "Draft it for me" section the PM chose "Document later" for: filled in the Builder.
  const isDocumentLater = (s: CycleReportSection) => isDraftedForYou(s) && sourceOf(s) === "later"
  // Only these are written by the AI; the PM fills the rest in the Builder
  // (user decision 2026-12-10).
  const aiSections = tickedSections.filter((s) => aiWritesInBatchOne(s) && !isDocumentLater(s))
  // The "Draft it for me" sections (statements, About the Company) have no writing style.
  const needingStyle = aiSections.filter((s) => !isDraftedForYou(s) && !styleOf(s))
  const missingStyle = needingStyle.length > 0

  // "Drafted for you" sections start from last year's text; one with none
  // needs an upload before Batch 1 can go ahead (user decision 2026-12-14).
  const baseTexts = useBatchOneBaseTexts(cycleId, candidates.some(isDraftedForYou))
  const baseTextUpload = useBaseTextUpload(cycleId)
  const [baseTextBusy, setBaseTextBusy] = useState<string | null>(null)
  const [baseTextErrors, setBaseTextErrors] = useState<Record<string, string>>({})
  const baseTextOf = (code: string) => baseTexts.data?.find((b) => b.section_code === code)
  const draftedInBatch = tickedSections.filter(isDraftedForYou)
  const needingSource = draftedInBatch.filter((s) => !sourceOf(s))
  const missingSource = needingSource.length > 0
  // Only "Draft it for me" needs last year's text; "Document later" needs nothing.
  const draftingInBatch = draftedInBatch.filter((s) => sourceOf(s) === "draft")
  const needingBaseText = draftingInBatch.filter((s) => baseTextOf(s.section_code)?.state === "missing")
  const missingBaseText = needingBaseText.length > 0
  const baseTextsLoading = draftingInBatch.length > 0 && !baseTexts.data
  const canContinue =
    tickedSections.length > 0 &&
    !missingStyle &&
    !missingSource &&
    !missingBaseText &&
    !baseTextsLoading &&
    allSaved

  const runBaseText = async (code: string, action: () => Promise<unknown>) => {
    setBaseTextBusy(code)
    setBaseTextErrors((prev) => ({ ...prev, [code]: "" }))
    try {
      await action()
    } catch (err) {
      setBaseTextErrors((prev) => ({ ...prev, [code]: baseTextError(err) }))
    } finally {
      setBaseTextBusy(null)
    }
  }
  const renderBaseText = (code: string) => (
    <BaseTextPanel
      status={baseTextOf(code)}
      busy={baseTextBusy === code}
      error={baseTextErrors[code] || null}
      onUpload={(file) =>
        runBaseText(code, () => baseTextUpload.upload.mutateAsync({ sectionCode: code, file }))
      }
      onRemove={() => runBaseText(code, () => baseTextUpload.remove.mutateAsync({ sectionCode: code }))}
    />
  )
  const isRtl = cycle.content_language === "arabic"

  const toggle = (code: string) => {
    setTicked((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  const writeBatchOne = async () => {
    if (progress) return
    setProgress({ done: 0, total: aiSections.length, saved: false })
    onWritingChange(true)
    try {
      await pmApi.setBatchOne(
        cycleId,
        tickedSections.map((s) => ({
          section_code: s.section_code,
          writing_style: aiWritesInBatchOne(s) && !isDraftedForYou(s) ? styleOf(s)! : undefined,
          source: isDraftedForYou(s) ? sourceOf(s) : undefined,
        })),
      )
    } catch (err) {
      toast.error((err as ApiError)?.message || "Couldn't save Batch 1. Try again.")
      setProgress(null)
      onWritingChange(false)
      return
    }
    // The server holds the choices now.
    setProgress({ done: 0, total: aiSections.length, saved: true })

    const failed = await writeSections(cycleId, aiSections, (done) =>
      setProgress({ done, total: aiSections.length, saved: true }),
    )
    // The Builder reads build-readiness first; a cached "not ready" from an
    // earlier visit would send the PM straight back to the cycle page.
    await qc.refetchQueries({ queryKey: QUERY_KEYS.BUILD_READINESS(cycleId) })
    qc.invalidateQueries({ queryKey: ["pm", "cycle", cycleId] })
    if (failed.length > 0) {
      const names = failed.map((s) => s.title).join(", ")
      toast.warning(`Couldn't write: ${names}. Open each one in the Report Builder and generate it there.`, {
        duration: Infinity,
      })
    } else {
      toast.success("Batch 1 is written.")
    }
    router.push(`/pm/cycles/${cycleId}/build`)
  }

  if (progress) {
    return <WritingLoader done={progress.done} total={progress.total} saved={progress.saved} />
  }
  if (step === 2 && themes.length === 0 && themesQuery.isFetching) {
    return <ThemesLoader />
  }

  // Writing styles picked here, shown on the tiles the way the Plan page shows
  // its unsaved picks. Saved with Batch 1 on "Go ahead".
  const pending: PendingSources = {}
  for (const [code, style] of Object.entries(styles)) pending[code] = { writing_style: style }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <PlanHeader cycleId={cycleId} cycleName={cycle.cycle_name} eyebrow="Batch 1" right={null} />

      <StepIndicator
        step={step}
        canAdvance={canContinue}
        onStep={(s) => {
          if (s === 1) setStep(1)
          else if (canContinue) setStep(2)
        }}
        labels={[
          { label: "Sections", sublabel: "Choose Batch 1" },
          { label: "Consent", sublabel: "Brief & concept messages" },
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
                {tickedSections.length} in Batch 1
              </span>
              <span className="ml-3">
                <BatchSaveStatus save={save} />
              </span>
              {missingStyle && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                  {needingStyle.length} need a writing style
                </span>
              )}
              {missingSource && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                  {needingSource.length} need{needingSource.length === 1 ? "s" : ""} a source
                </span>
              )}
              {missingBaseText && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                  {needingBaseText.length} need{needingBaseText.length === 1 ? "s" : ""} last year&apos;s text
                </span>
              )}
            </div>
          </div>

          <BatchHowTo
            title="How to fill Batch 1"
            steps={[
              <>Click <b>&quot;Not in Batch 1&quot;</b> on a section to put it in this batch.</>,
              <>
                AI-written sections: pick a writing style. The AI writes them from the company description, the
                strategic brief, the concept messages and any uploaded meetings; no department is needed.
              </>,
              <>
                Leadership messages and About the Company: after adding them to Batch 1, choose a source. The
                AI drafts from last year&apos;s text, or you add a document later in the Report Builder.
              </>,
              <>Other sections need no picks: you fill them in the Report Builder.</>,
            ]}
          />

          <PlanSectionGrid
            cycleId={cycleId}
            sections={shown}
            feeders={[]}
            departments={departments}
            onPendingChange={(code, change) => {
              const style = change.writing_style
              if (style) setStyles((prev) => ({ ...prev, [code]: style }))
            }}
            pending={pending}
            isRtl={isRtl}
            batchOne={{
              codes: ticked,
              onToggle: toggle,
              renderBaseText,
              needsBaseText: needingBaseText.map((s) => s.section_code),
              sourceOf: (code) => sources[code],
              onSourceChange: (code, source) => setSources((prev) => ({ ...prev, [code]: source })),
              needsSource: needingSource.map((s) => s.section_code),
            }}
          />

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <AddSectionPicker cycleId={cycleId} departments={departments} batchOneScreen />
            <div className="flex items-center gap-3">
              {tickedSections.length === 0 || missingStyle || missingSource || missingBaseText ? (
                <span className="hidden text-xs text-amber-700 sm:block">
                  {tickedSections.length === 0
                    ? "Put at least one section in Batch 1 to continue."
                    : missingStyle
                      ? "Choose a writing style for every Batch 1 section to continue."
                      : missingSource
                        ? `Choose a source for ${needingSource.map((s) => s.title).join(" and ")} to continue.`
                        : `Upload last year's ${needingBaseText.map((s) => s.title).join(" and ")} to continue.`}
                </span>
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
          <ConsentStep
            cycle={cycle}
            sections={tickedSections}
            styleOf={styleOf}
            sourceOf={sourceOf}
            baseTextOf={baseTextOf}
            isRtl={isRtl}
          />
          <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Suggested themes</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Made from the company description, the strategic brief and the concept messages.
              Ticked themes are used in every Batch 1 section. Department themes are added when
              the plan is built.
            </p>
            <div className="mt-4">
              {themes.length > 0 ? (
                <SuggestedThemesEditor
                  cycleId={cycleId}
                  themes={themes}
                  isRtl={isRtl}
                  onBusyChange={setThemesBusy}
                />
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-600">
                    {themesQuery.isError
                      ? "The themes couldn't be made."
                      : "No suggested themes yet."}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => themesQuery.refetch()}
                    className="border-slate-200 bg-white"
                  >
                    Try again
                  </Button>
                </div>
              )}
            </div>
          </div>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Write Batch 1?"
            description="The client hasn't chosen their concept messages yet, so Batch 1 uses all concept messages with equal weight."
            confirmLabel="Yes, write Batch 1"
            variant="default"
            onConfirm={() => {
              setConfirming(false)
              writeBatchOne()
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
              onClick={() => setConfirming(true)}
              disabled={themesBusy || !allSaved}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              {themesBusy ? "Saving themes…" : "Go ahead: write Batch 1"}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/**
 * Write each section with the AI, 4 at a time, then try the failed ones once
 * more after a short pause (same as Start Building on the Plan page).
 *
 * Returns the sections that still failed.
 */
async function writeSections(
  cycleId: string,
  sections: CycleReportSection[],
  onDone: (done: number) => void,
): Promise<CycleReportSection[]> {
  let done = 0
  const onWritten = () => {
    done += 1
    onDone(done)
  }
  const failedFirst = await writeEachOnce(cycleId, sections, onWritten)
  if (failedFirst.length === 0) return []

  await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS))
  return writeEachOnce(cycleId, failedFirst, onWritten)
}

/** Write each section once, 4 at a time. Returns the ones that failed. */
async function writeEachOnce(
  cycleId: string,
  sections: CycleReportSection[],
  onWritten: () => void,
): Promise<CycleReportSection[]> {
  const results = await mapWithConcurrency(sections, SECTION_WRITES_AT_ONCE, async (s) => {
    // The "Draft it for me" sections have their own writer (they are not AI-written sections).
    if (isDraftedForYou(s)) await pmApi.writeBatchOneStatement(cycleId, s.section_code)
    else await pmApi.generateSection(cycleId, s.section_code)
    onWritten()
  })
  const failed: CycleReportSection[] = []
  results.forEach((result, index) => {
    if (result.status === "rejected") failed.push(sections[index])
  })
  return failed
}

function ConsentStep({
  cycle,
  sections,
  styleOf,
  sourceOf,
  baseTextOf,
  isRtl,
}: {
  cycle: CycleForBatchOne
  sections: CycleReportSection[]
  styleOf: (s: CycleReportSection) => WritingStyle | null
  sourceOf: (s: CycleReportSection) => BatchOneSource | undefined
  /** What each "Drafted for you" section starts from. */
  baseTextOf: (sectionCode: string) => BaseTextStatus | undefined
  isRtl: boolean
}) {
  const [showFullBrief, setShowFullBrief] = useState(false)
  const brief = (cycle.kickoff_brief ?? "").trim()
  const messageCount = (cycle.concept_messages ?? []).length

  return (
    <div className="space-y-5">
      <BatchOneSummary
        sections={sections}
        styleOf={styleOf}
        sourceOf={sourceOf}
        baseTextOf={baseTextOf}
        messageCount={messageCount}
        isRtl={isRtl}
      />

      <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Strategic brief</h2>
          {brief.length > 400 && (
            <button
              type="button"
              className="text-xs font-medium text-indigo-600 hover:underline"
              onClick={() => setShowFullBrief((v) => !v)}
            >
              {showFullBrief ? "Show less" : "View full brief"}
            </button>
          )}
        </div>
        <p className="mt-2 whitespace-pre-line text-sm text-slate-700" dir={isRtl ? "rtl" : undefined}>
          {showFullBrief || brief.length <= 400 ? brief : `${brief.slice(0, 400)}…`}
        </p>
      </div>

      <ConceptMessagesUsed
        areas={cycle.areas_of_focus ?? []}
        messages={cycle.concept_messages ?? []}
        clientChose={false}
        isRtl={isRtl}
      />
    </div>
  )
}

/** What Batch 1 will write and what it is written from. */
function BatchOneSummary({
  sections,
  styleOf,
  sourceOf,
  baseTextOf,
  messageCount,
  isRtl,
}: {
  sections: CycleReportSection[]
  styleOf: (s: CycleReportSection) => WritingStyle | null
  sourceOf: (s: CycleReportSection) => BatchOneSource | undefined
  baseTextOf: (sectionCode: string) => BaseTextStatus | undefined
  messageCount: number
  isRtl: boolean
}) {
  // Drafted by the AI now: "Draft it for me" with the "Draft it for me" source.
  const draftsNow = (s: CycleReportSection) => isDraftedForYou(s) && sourceOf(s) !== "later"
  const anyDrafted = sections.some(draftsNow)
  return (
    <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">What Batch 1 will write</h2>
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {sections.length} {sections.length === 1 ? "section" : "sections"}
        </span>
      </div>

      <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-500">Written from</p>
      <p className="mt-1.5 text-sm text-slate-700">
        The company description, the strategic brief, all {messageCount} concept messages, any
        uploaded meetings and the ticked suggested themes, in
        the company&apos;s tone. No department answers are used.
      </p>

      <p className="mt-5 text-xs font-medium uppercase tracking-wider text-slate-500">Sections</p>
      <ol className="mt-2 grid gap-2 sm:grid-cols-2">
        {sections.map((s, i) => (
          <li
            key={s.section_code}
            dir={isRtl ? "rtl" : undefined}
            className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
          >
            <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-white text-[11px] font-semibold tabular-nums text-slate-500">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900">{s.title}</span>
              {draftsNow(s) && (
                // English label inside a row that may be right-to-left: keep the
                // words in order, but align it with the title.
                <span
                  dir="ltr"
                  className={cn("block truncate text-[11px] text-slate-500", isRtl && "text-right")}
                >
                  From: {baseTextLabel(baseTextOf(s.section_code))}
                </span>
              )}
            </span>
            <SectionWayBadge section={s} styleOf={styleOf} documentLater={!draftsNow(s) && isDraftedForYou(s)} />
          </li>
        ))}
      </ol>
      {anyDrafted && (
        <p className="mt-3 text-xs text-slate-500">
          <span className="font-medium text-slate-700">Drafted for you:</span> starts from last
          year&apos;s text and is updated for this year.
        </p>
      )}
    </div>
  )
}

/** Where a "Drafted for you" section's starting text comes from, in a few words. */
function baseTextLabel(status: BaseTextStatus | undefined): string {
  if (!status) return "…"
  if (status.state === "upload") return status.file_name ?? "uploaded file"
  if (status.state === "company_description") return "company description"
  if (status.state === "previous_report") {
    return status.fiscal_year ? `uploaded FY${status.fiscal_year} report` : "uploaded report"
  }
  if (status.state === "previous_cycle") {
    return status.fiscal_year ? `FY${status.fiscal_year} report` : "last year's report"
  }
  return "nothing yet"
}

/** How one Batch 1 section is written: "Drafted for you" or its writing style. */
function SectionWayBadge({
  section,
  styleOf,
  documentLater,
}: {
  section: CycleReportSection
  styleOf: (s: CycleReportSection) => WritingStyle | null
  /** A "Draft it for me" section the PM chose "Document later" for. */
  documentLater: boolean
}) {
  if (documentLater) {
    return (
      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        You add it later
      </span>
    )
  }
  if (isDraftedForYou(section)) {
    return (
      <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
        Drafted for you
      </span>
    )
  }
  if (!aiWritesInBatchOne(section)) {
    return (
      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        You fill it in
      </span>
    )
  }
  const style = styleOf(section)
  const label = WRITING_STYLES.find((w) => w.value === style)?.label ?? "AI-written"
  return (
    <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
      {label}
    </span>
  )
}

// The app's Centriyon loader, same as Start Building on the Plan page.
const BATCH_ONE_MILESTONES = ["Saving your Batch 1 choices", "Writing each section"]
const BATCH_ONE_TIPS = [
  "Batch 1 is written from the company description, the strategic brief, every concept message and any uploaded meetings.",
  "No department answers are needed for Batch 1; departments keep answering their questions meanwhile.",
  "The Chairman's Statement, CEO's Review and About the Company follow last year's layout when there is one.",
  "Every Batch 1 section can be edited and refined in the Report Builder.",
]

/** Shown while the Batch 1 themes are made. */
function ThemesLoader() {
  return (
    <AiLoadingOverlay
      title="Suggesting themes"
      subtitle="Finding the story threads in the brief and the concept messages."
      milestones={["Reading the brief and concept messages", "Finding the themes"]}
      indeterminate
      showProgress={false}
      tips={BATCH_ONE_TIPS}
    />
  )
}

/** Shown while Batch 1 is saved and written. */
function WritingLoader({ done, total, saved }: { done: number; total: number; saved: boolean }) {
  const percent = total > 0 ? Math.min(99, Math.round((done / total) * 100)) : 0
  return (
    <AiLoadingOverlay
      title="Writing Batch 1"
      subtitle={
        saved
          ? `Writing ${Math.min(done + 1, total)} of ${total} sections. This can take a few minutes; keep this tab open.`
          : "Saving your Batch 1 choices."
      }
      milestones={BATCH_ONE_MILESTONES}
      activeMilestone={saved ? 1 : 0}
      showProgress={false}
      controlledProgress={percent}
      tips={BATCH_ONE_TIPS}
    />
  )
}
