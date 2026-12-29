"use client"

import { Suspense, use, useState, useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { pmApi } from "@/lib/api/pm"
import { reportReviewApi } from "@/lib/api/reportReview"
import { QUERY_KEYS } from "@/lib/constants"
import { RouteGuard } from "@/components/auth/RouteGuard"
import {
  useBuildReadiness,
  useFinalReport,
  usePMCycleSections,
  useAssemblyReadiness,
  useReportApproval,
} from "@/hooks/useReportBuilder"
import { useReportReview } from "@/hooks/useReportReview"
import { useAuth } from "@/contexts/AuthContext"
import { BatchCommentsMenu, BatchShareControls } from "@/components/report-review/BatchShareControls"
import { SectionFindingsBanner } from "@/components/report/SectionFindingsBanner"
import {
  FixPrefillContext,
  VALIDATION_SUMMARY_CODE,
  findingsBySection,
  highlightRegex,
  highlightsBySection,
} from "@/lib/validation-fixes"
import { ProseHighlightContext } from "@/components/ui/prose-preview"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { PageLoader } from "@/components/ui/spinner"
import { EmptyState } from "@/components/ui/empty-state"
import { Button } from "@/components/ui/button"
import { SectionList } from "@/components/report/SectionList"
import { SectionDetail } from "@/components/report/SectionDetail"
import type { ApiError } from "@/lib/api/client"
import type { ContentLanguage, CycleReportSection } from "@/types"
import { AssembleEntry } from "@/components/report/AssembleEntry"
import { SectionOutlineDialog } from "@/components/report/SectionOutlineDialog"
import {
  ExecutiveSummaryPanel,
  EXECUTIVE_SUMMARY_CODE,
} from "@/components/report/ExecutiveSummaryPanel"
import { ArrowLeft, ChevronsRight, ClipboardList, FileText, List, ShieldAlert } from "lucide-react"
import { isReportGeneratedSection, isSectionReady } from "@/lib/section-filters"

export default function ReportBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      {/* useSearchParams (in BuilderShell) needs a Suspense boundary in the
          App Router. */}
      <Suspense fallback={<PageLoader />}>
        <BuilderShell cycleId={id} />
      </Suspense>
    </RouteGuard>
  )
}

/**
 * Why a batch section is read-only, from its batch's client status, or null.
 * After Request changes the whole batch is read-only (user decision
 * 2026-12-09): commented sections are fixed in the next batch, the rest count
 * as approved.
 */
function batchLockNote(
  batchNo: number | null | undefined,
  status: string | null | undefined,
  clientCommented: boolean,
): string | null {
  if (!batchNo) return null
  if (status === "pending") {
    return `Batch ${batchNo} is with the client, so its sections can't change until they answer.`
  }
  // The client may comment on it in its own batch's review or a later one's.
  if (clientCommented) {
    return "The client asked for changes here. Put it in the next batch, then make the changes yourself in the Report Builder."
  }
  if (status === "changes_requested") {
    return `The client approved this section in Batch ${batchNo} (they asked for changes elsewhere), so it's read-only.`
  }
  if (status === "approved") {
    return `The client approved Batch ${batchNo}, so this section is read-only. Put it in a later batch to update it.`
  }
  return null
}

/**
 * A section the client commented on, in an earlier batch, can move into the
 * latest batch while that batch hasn't gone to the client yet (user decision
 * 2026-12-10). Then the PM makes the client's changes there; no AI runs.
 */
function canMoveIntoLatest(
  batchNo: number | null | undefined,
  latestBatch: number,
  latestStatus: string | null | undefined,
  clientCommented: boolean,
): boolean {
  if (!clientCommented || !batchNo || batchNo >= latestBatch) return false
  return !latestStatus
}

/** The batches that have sections, in order (batch delivery). */
function batchNumbers(sections: CycleReportSection[]): number[] {
  const numbers: number[] = []
  for (const section of sections) {
    if (section.batch_no && !numbers.includes(section.batch_no)) numbers.push(section.batch_no)
  }
  return numbers.sort((a, b) => a - b)
}

function BuilderShell({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const [outlineOpen, setOutlineOpen] = useState(false)
  // Set when a subsection row is clicked; cleared once the heading has been
  // scrolled to. Kept in state rather than scrolled inline because selecting a
  // different section has to render its body first — the element does not
  // exist yet at the moment of the click.
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null)
  const readinessQuery = useBuildReadiness(cycleId)
  const sectionsQuery = usePMCycleSections(cycleId)
  const { data: pmData } = usePMCycleDashboard(cycleId)
  // A report was assembled and a section has changed since. Same query the
  // header's AssembleEntry reads, so the banner below and the "Assemble again"
  // button can never disagree — React Query serves both from one fetch.
  const stale = !!useAssemblyReadiness(cycleId).data?.stale
  // Signed off — from this side's Approve & Lock or a Communication Hub reviewer —
  // or with the client for review, when the server refuses edits too.
  const signedOff = !!useReportApproval(cycleId).data?.locked
  // Closed once the report was sent to the client: changes then go through
  // Edit report on the report page, never back through the Builder.
  const sentToClient = !!useReportReview(cycleId).data?.share
  const withClient = sentToClient
  const { user } = useAuth()
  const isSpark = user?.role === "spark_internal"

  // A Fix button on the validation page links here with ?section= (open that
  // section) and, for an AI fix, ?fix= (the refine instruction to start with).
  // Read once, from the router - not window.location: on a link click inside
  // the app the new page renders before the address bar changes, so
  // window.location still held the validation page's URL and the builder
  // opened on its first section instead.
  const searchParams = useSearchParams()
  const [selectedCode, setSelectedCode] = useState<string | null>(() =>
    searchParams.get("section"),
  )
  // `todo` is a fix the PM does by hand (an uncovered brief ask): shown in the
  // banner, kept out of the refine box.
  const [fix, setFix] = useState<{ sectionCode: string; text: string; manual: boolean } | null>(() => {
    const sectionCode = searchParams.get("section")
    const aiText = searchParams.get("fix")
    const todo = searchParams.get("todo")
    if (!sectionCode) return null
    if (aiText) return { sectionCode, text: aiText, manual: false }
    if (todo) return { sectionCode, text: todo, manual: true }
    return null
  })
  // Which side is open: the validation card ("fix") or the section list
  // ("list"). Only one at a time, so the text keeps its width. Arriving from
  // a Fix button opens the card; picking a section from the list opens the list.
  const [side, setSide] = useState<"fix" | "list">(() =>
    searchParams.get("fix") || searchParams.get("todo") ? "fix" : "list",
  )

  // Only when the PM came from the validation page's Fix button: a PM who
  // just went back to the Builder to change something should not be shown
  // every finding (user decision, 2026-10-25). Read once, for the whole visit.
  const [fromValidation] = useState(() => searchParams.get("from") === "validation")

  // The last validation's findings, by section, for the banner and the rail's
  // counts. The summary is filed under its own code in each.
  const lastValidation = useFinalReport(cycleId).data?.validation
  const validation = fromValidation ? lastValidation : undefined
  const findings = validation ? findingsBySection(validation) : {}
  if (findings[VALIDATION_SUMMARY_CODE]) {
    findings[EXECUTIVE_SUMMARY_CODE] = findings[VALIDATION_SUMMARY_CODE]
  }
  const highlights = validation ? highlightsBySection(validation) : {}
  const findingCounts: Record<string, number> = {}
  for (const [code, lines] of Object.entries(findings)) {
    findingCounts[code] = lines.length
  }

  const readiness = readinessQuery.data
  // Batch delivery: the builder holds every section in a batch. There is no
  // Executive Summary, Review Plan or Assemble until the full report (Stage 3).
  // Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-2.md
  const batchCycle = readiness?.delivery_mode === "batches"
  // Draft 1 has started (Stage 3): the builder shows the full report like any
  // cycle, every section editable, with Assemble and report sharing
  // (plan batch-delivery-stage-3.md).
  const fullReport = batchCycle && !!readiness?.plan_locked
  const batchMode = batchCycle && !fullReport
  // Each batch's client status: its sections are read-only while the client
  // has it, and for good once they approve. The server refuses edits too.
  const batchesQuery = useQuery({
    queryKey: ["pm", "batches", cycleId],
    queryFn: () => pmApi.getBatches(cycleId),
    enabled: batchCycle && isSpark,
  })
  const lockedForAll = signedOff || sentToClient
  // Every section in a batch (all batches): for the share chips.
  const sections = (sectionsQuery.data ?? []).filter(
    (s) => !isReportGeneratedSection(s) && (!batchMode || !!s.batch_no),
  )
  // Batch delivery: the list shows one batch at a time, the latest by default
  // (user decision 2026-12-10). Tabs switch to an earlier batch to read it.
  // A batch whose sections all moved on (updated in a later batch) still has a
  // tab: it was sent to the client.
  const batchSummaries = batchesQuery.data?.batches ?? []
  const allBatchNos = batchNumbers(sections)
  for (const summary of batchSummaries) {
    if (summary.share_status && !allBatchNos.includes(summary.batch_no)) allBatchNos.push(summary.batch_no)
  }
  // Never sent, but its sections moved on: their text is kept, so it has a tab too.
  for (const section of sections) {
    for (const key of Object.keys(section.batch_texts ?? {})) {
      if (batchMode && !allBatchNos.includes(Number(key))) allBatchNos.push(Number(key))
    }
  }
  allBatchNos.sort((a, b) => a - b)
  const latestBatch = allBatchNos[allBatchNos.length - 1] ?? 0
  // "View sections" on the cycle page opens a batch's own tab (?batch=1).
  const [pickedBatch, setPickedBatch] = useState<number | null>(() => {
    const asked = Number(searchParams.get("batch"))
    return Number.isInteger(asked) && asked > 0 ? asked : null
  })
  // While the batch list loads, a picked tab can't be checked yet: keep it,
  // or "View sections" showed the latest batch first, then jumped (2026-12-10).
  const batchesLoading = batchMode && isSpark && batchesQuery.isPending
  const keepPicked = !!pickedBatch && (allBatchNos.includes(pickedBatch) || batchesLoading)
  const viewingBatch = keepPicked && pickedBatch ? pickedBatch : latestBatch
  // The section list's scroll box: back to the top on each tab switch.
  const listScrollRef = useRef<HTMLDivElement>(null)

  /** Open a batch's tab: kept in the link (so a refresh stays on it) and from the top. */
  const openBatchTab = (n: number, keepSelection = false) => {
    setPickedBatch(n)
    if (!keepSelection) setSelectedCode(null)
    const params = new URLSearchParams(window.location.search)
    params.set("batch", String(n))
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false })
    if (listScrollRef.current) listScrollRef.current.scrollTop = 0
  }
  // An earlier batch that went to the client is shown as the client read it
  // (user decision 2026-12-10): every section it had, with that text,
  // read-only, including sections updated in a later batch since.
  const viewingSummary = batchSummaries.find((b) => b.batch_no === viewingBatch)
  const showSentCopy =
    batchMode && viewingBatch < latestBatch && !!viewingSummary?.share_status && !!viewingSummary.version_no
  const sentQuery = useQuery({
    queryKey: ["pm", "batch-sent", cycleId, viewingBatch, viewingSummary?.version_no],
    queryFn: () => reportReviewApi.batchSentSections(cycleId, viewingBatch, viewingSummary?.version_no ?? 0),
    enabled: showSentCopy && isSpark,
  })
  // Section code → the later batch it was updated in (shown with the text it had here).
  const movedOn = new Map<string, number>()
  let shownSections = batchMode ? sections.filter((s) => s.batch_no === viewingBatch) : sections
  // The tab's sections aren't known yet: show a loader, not "0 of 0" (2026-12-10).
  const tabLoading = batchesLoading || (showSentCopy && sentQuery.isPending)
  if (showSentCopy && sentQuery.data) {
    const allRows = sectionsQuery.data ?? []
    const fromCopy: CycleReportSection[] = []
    // Only the sections this batch sent (a later batch's copy also repeats
    // earlier batches' sections; the server tells which ones are its own).
    const ownCodes = viewingSummary?.sent_sections ?? []
    for (const sent of sentQuery.data) {
      if (!ownCodes.includes(sent.section_code)) continue
      const live = allRows.find((s) => s.section_code === sent.section_code)
      if (!live) continue
      if (live.batch_no === viewingBatch) {
        fromCopy.push(live)
      } else {
        if (live.batch_no) movedOn.set(live.section_code, live.batch_no)
        fromCopy.push({ ...live, content: sent.content ?? "", batch_no: viewingBatch })
      }
    }
    shownSections = fromCopy
  }
  // Moved sections the client never read in this batch: the text kept when
  // they moved. The colleague a batch is shared with sees the same sections.
  const clientMoved = new Set(movedOn.keys())
  if (batchMode) {
    const kept: CycleReportSection[] = []
    for (const section of sections) {
      const text = section.batch_texts?.[String(viewingBatch)]
      if (!text || clientMoved.has(section.section_code)) continue
      if (!section.batch_no || section.batch_no <= viewingBatch) continue
      movedOn.set(section.section_code, section.batch_no)
      kept.push({ ...section, content: text, batch_no: viewingBatch })
    }
    shownSections = [...shownSections, ...kept]
  }
  const qc = useQueryClient()
  const [moving, setMoving] = useState(false)

  // Scroll to the clicked subsection once its section's body has rendered.
  //
  // Two frames, not one: selecting a different section re-renders the panel,
  // and on the first frame after that state change the new body — and so the
  // heading — is not in the DOM yet. Missing the element is harmless, it just
  // leaves the panel at the top, which is where it would have been anyway.
  useEffect(() => {
    if (!pendingAnchor) return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        document
          .getElementById(pendingAnchor)
          ?.scrollIntoView({ behavior: "smooth", block: "start" })
        setPendingAnchor(null)
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [pendingAnchor, selectedCode])

  // Defend against deep-linking into an unbuildable cycle.
  useEffect(() => {
    if (readiness && !readiness.can_build) {
      toast.error("This cycle isn't ready to build yet")
      router.replace(`/pm/cycles/${cycleId}`)
    }
  }, [readiness, router, cycleId])

  if (readinessQuery.isLoading || sectionsQuery.isLoading) return <PageLoader />

  // Only when there is nothing to show. A failed RELOAD (after a save, say)
  // keeps the builder on screen with what it has; replacing it with this page
  // made one dropped connection look like losing access.
  if (
    (readinessQuery.isError && !readinessQuery.data) ||
    (sectionsQuery.isError && !sectionsQuery.data)
  ) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Can't open the builder"
        description="This cycle's builder couldn't be loaded — you may not have access to it."
        action={
          <Link href={`/pm/cycles/${cycleId}`}>
            <Button variant="outline">Back to cycle</Button>
          </Link>
        }
      />
    )
  }

  // Redirect effect above handles this — render a skeleton meanwhile.
  if (readiness && !readiness.can_build) return <PageLoader />

  const ordered = [...shownSections].sort((a, b) => a.display_order - b.display_order)
  const total = shownSections.length
  // How much of the report has something in it. Auto sections are rendered at
  // assembly time, so they count as done. The Executive Summary is not in this
  // list at all: it is synthetic, so it can't move the counter.
  const written = shownSections.filter(isSectionReady).length
  const writtenPct = total > 0 ? Math.round((written / total) * 100) : 0
  // Default to the first section until the PM picks one — derived during render
  // (no effect) so the initial selection never causes a cascading re-render.
  const effectiveCode = selectedCode ?? ordered[0]?.section_code ?? null
  const selected =
    shownSections.find((s) => s.section_code === effectiveCode) ??
    sections.find((s) => s.section_code === effectiveCode) ??
    null
  const selectedMovedTo = selected ? movedOn.get(selected.section_code) : undefined
  const movedTextNote =
    selected && clientMoved.has(selected.section_code)
      ? `This is the text the client saw in Batch ${viewingBatch}.`
      : `This is the text it had in Batch ${viewingBatch}.`
  const selectedBatch = batchesQuery.data?.batches.find((b) => b.batch_no === selected?.batch_no)
  const clientCommented = !!batchesQuery.data?.client_changes.some(
    (c) => c.section_code === selected?.section_code,
  )
  const latestStatus = batchesQuery.data?.batches.find((b) => b.batch_no === latestBatch)?.share_status
  const canMove =
    !selectedMovedTo && canMoveIntoLatest(selected?.batch_no, latestBatch, latestStatus, clientCommented)
  const moveIntoLatest = async () => {
    if (!selected || moving) return
    setMoving(true)
    try {
      // No departments: it only moves; the PM makes the client's changes.
      await pmApi.updateIntoBatch(cycleId, latestBatch, selected.section_code, [])
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId) })
      await qc.invalidateQueries({ queryKey: ["pm", "batches", cycleId] })
      // The moved section stays open in its new tab.
      openBatchTab(latestBatch, true)
      toast.success(`Moved into Batch ${latestBatch}. Make the client's changes now.`)
    } catch (err) {
      toast.error((err as ApiError)?.message || "Couldn't move this section. Try again.")
    } finally {
      setMoving(false)
    }
  }
  const batchNoteText = !batchMode
    ? null
    : selectedMovedTo
      ? `Updated in Batch ${selectedMovedTo}. ${movedTextNote} The current text is in the Batch ${selectedMovedTo} tab.`
      : batchLockNote(selected?.batch_no, selectedBatch?.share_status, clientCommented)
  const batchNote = canMove ? (
    <span className="flex flex-wrap items-center gap-3">
      <span>The client asked for changes here. Move it into Batch {latestBatch} to make them.</span>
      <Button size="sm" onClick={moveIntoLatest} disabled={moving} className="bg-indigo-600 text-white hover:bg-indigo-700">
        {moving ? "Moving…" : `Move into Batch ${latestBatch}`}
      </Button>
    </span>
  ) : batchNoteText
  const reportLocked = lockedForAll || !!batchNote
  const commentedCodes = new Set((batchesQuery.data?.client_changes ?? []).map((c) => c.section_code))
  const lockedCodes = batchMode
    ? ordered
        .filter((s) => {
          if (movedOn.has(s.section_code)) return true
          const status = batchesQuery.data?.batches.find((b) => b.batch_no === s.batch_no)?.share_status
          return !!batchLockNote(s.batch_no, status, commentedCodes.has(s.section_code))
        })
        .map((s) => s.section_code)
    : []
  // The Executive Summary has no section row — the rail selects it by its
  // synthetic code and the right pane swaps in its own read-only panel.
  const execSummarySelected = effectiveCode === EXECUTIVE_SUMMARY_CODE
  const cycleMeta = (pmData as { cycle?: { cycle_name?: string; content_language?: ContentLanguage } } | undefined)?.cycle
  const cycleName = cycleMeta?.cycle_name
  const contentLanguage = cycleMeta?.content_language ?? "english"
  const isRtl = contentLanguage === "arabic"
  const suggestion = fix?.sectionCode === effectiveCode ? fix.text : null
  const sectionFindings = effectiveCode ? findings[effectiveCode] ?? [] : []
  // The validation card shows only for a section with something to fix.
  const hasCard = !!effectiveCode && !reportLocked && (sectionFindings.length > 0 || !!suggestion)
  const listFolded = hasCard && side === "fix"
  // The fix counts as done once the section was edited since the check, and,
  // for banned words, none is left in the text. Same rule as the Validation
  // page's "Fixed"; an Undo back to the checked text clears it again.
  const editedSinceCheck = validation?.edited_since_check ?? []
  const bannedLeft = effectiveCode ? validation?.voice_left?.[effectiveCode] ?? [] : []
  const fixDone =
    !!suggestion &&
    !!effectiveCode &&
    editedSinceCheck.includes(effectiveCode) &&
    !bannedLeft.some((phrase) => suggestion.toLowerCase().includes(`"${phrase}"`))

  return (
    <div className="relative flex h-[calc(100vh-8.5rem)] flex-col gap-6">
      {/* Header */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            // A batch report goes up to its cycle page. History can hold the
            // Batch 1 screen, which sends a written batch straight back here.
            if (batchCycle) {
              router.push(`/pm/cycles/${cycleId}`)
              return
            }
            // Go back to wherever the PM actually came from. The plan page
            // mirrors its wizard step into the URL, so this returns to Themes
            // — the screen Start Building launches from — rather than to
            // Sections.
            //
            // The fallback covers a direct link or a new tab, where there is
            // no history to pop. It goes to that same Themes step, not to the
            // cycle page: the builder's predecessor is the plan, and landing a
            // step further out than the arrow promises is its own surprise.
            if (window.history.length > 1) router.back()
            else router.push(`/pm/cycles/${cycleId}/plan?step=2`)
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
          aria-label="Go back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-slate-900">
          Report Builder{cycleName ? ` — ${cycleName}` : ""}
        </h1>
        {/* Same dialog as the rail's own "Outline" row — up here it
            is reachable without scrolling the rail to the bottom. */}
        <Button
          variant="outline"
          onClick={() => setOutlineOpen(true)}
          className="shrink-0 border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <List className="mr-1.5 h-4 w-4" />
          Outline
        </Button>
        {batchMode && (
          // Only the open tab's batch: its own share and comments. An earlier
          // batch's comments are read on its own tab (user decision 2026-12-10).
          <BatchShareControls cycleId={cycleId} batchNos={viewingBatch ? [viewingBatch] : []} isSpark={isSpark} />
        )}
        {fullReport && !fromValidation && (
          // The client's last comments on the batches, to work into Draft 1.
          // Hidden while fixing a validation finding (user 2026-12-10).
          <BatchCommentsMenu
            cycleId={cycleId}
            batchNos={(batchesQuery.data?.batches ?? [])
              .filter((b) => b.share_status === "changes_requested")
              .map((b) => b.batch_no)}
            isSpark={isSpark}
          />
        )}
        {!batchMode && (
          <>
            {/* A batch cycle has no plan screen. */}
            {!batchCycle && (
              <Link href={`/pm/cycles/${cycleId}/plan`} className="shrink-0">
                <Button variant="outline" className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                  <ClipboardList className="mr-1.5 h-4 w-4" />
                  Review Plan
                </Button>
              </Link>
            )}
            <AssembleEntry cycleId={cycleId} />
          </>
        )}
      </div>

      {/* Body — two cards */}
      <div className="flex min-h-0 flex-1 gap-6">
        {/* Left — folded to a strip while the validation card is open */}
        {listFolded && (
          <button
            type="button"
            onClick={() => setSide("list")}
            title="Open the section list"
            className="flex w-[52px] shrink-0 flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-white py-3 text-indigo-600 shadow-sm transition-colors hover:bg-indigo-50"
          >
            <ChevronsRight className="h-4 w-4 shrink-0" />
            <span className="text-xs font-semibold text-slate-500 [writing-mode:vertical-rl]">
              Sections · {written} of {total} written
            </span>
          </button>
        )}

        {/* Left — progress + section list */}
        <div
          className={`${listFolded ? "hidden" : "flex"} w-[360px] shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm`}
        >
          {batchMode && allBatchNos.length > 1 && (
            <div className="flex shrink-0 gap-1 border-b border-slate-100 px-3 pt-3" role="tablist">
              {allBatchNos.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="tab"
                  aria-selected={n === viewingBatch}
                  onClick={() => openBatchTab(n)}
                  className={
                    n === viewingBatch
                      ? "rounded-t-lg border-b-2 border-indigo-600 px-3 py-2 text-sm font-semibold text-indigo-700"
                      : "rounded-t-lg px-3 py-2 text-sm font-medium text-slate-500 hover:text-slate-800"
                  }
                >
                  Batch {n}
                </button>
              ))}
            </div>
          )}
          <div className="shrink-0 border-b border-slate-100 px-5 py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                {tabLoading ? "Loading sections…" : `${written} of ${total} sections written`}
              </span>
              <FileText className="h-4 w-4 text-slate-400" />
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{ width: `${writtenPct}%` }}
              />
            </div>
          </div>
          <div ref={listScrollRef} className="flex-1 overflow-y-auto">
            {tabLoading ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : (
            <SectionList
              sections={ordered}
              selectedCode={effectiveCode}
              onSelect={(code, anchorId) => {
                setSelectedCode(code)
                setPendingAnchor(anchorId ?? null)
                setSide("list")
                // The suggested fix belongs to the section it came for.
                if (code !== fix?.sectionCode) setFix(null)
              }}
              isRtl={isRtl}
              showExecutiveSummary={!batchMode}
              showBatch={batchMode}
              onViewAll={() => setOutlineOpen(true)}
              findingCounts={findingCounts}
            />
            )}
          </div>
        </div>

        {/* Right — mode-appropriate detail */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
          {execSummarySelected ? (
            <ExecutiveSummaryPanel />
          ) : (
            // Withdrawn once the fix is done, so the AI box empties itself.
            <FixPrefillContext.Provider value={fix && !fix.manual && !fixDone ? fix : null}>
              {/* The open section's findings, marked in its preview. */}
              <ProseHighlightContext.Provider
                value={
                  reportLocked || !effectiveCode
                    ? null
                    : highlightRegex(highlights[effectiveCode])
                }
              >
                <SectionDetail
                  section={selected}
                  cycleId={cycleId}
                  stale={stale}
                  reportLocked={reportLocked}
                  withClient={withClient && !signedOff}
                  lockedNote={batchNote ?? undefined}
                  batchMode={batchMode}
                  hasFindings={!!effectiveCode && (findings[effectiveCode]?.length ?? 0) > 0}
                  contentLanguage={contentLanguage}
                  isRtl={isRtl}
                />
              </ProseHighlightContext.Provider>
            </FixPrefillContext.Provider>
          )}
        </div>

        {/* Right — the validation card, folded while the list is open */}
        {hasCard && (
          <SectionFindingsBanner
            cycleId={cycleId}
            findings={sectionFindings}
            suggestion={suggestion}
            fixed={fixDone}
            isSummary={execSummarySelected}
            folded={side === "list"}
            onToggle={() => setSide(side === "fix" ? "list" : "fix")}
          />
        )}
      </div>

      <SectionOutlineDialog
        cycleId={cycleId}
        sections={ordered}
        open={outlineOpen}
        onOpenChange={setOutlineOpen}
        onSelect={setSelectedCode}
        reportLocked={lockedForAll}
        lockedCodes={lockedCodes}
        isRtl={isRtl}
      />
    </div>
  )
}
