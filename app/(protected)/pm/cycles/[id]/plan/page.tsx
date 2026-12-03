"use client"

import { useAiStep } from "@/hooks/useAiStep"
import { use, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Layers,
  Loader2,
  Lock,
  Palette,
  Sparkles,
} from "lucide-react"
import { RouteGuard } from "@/components/auth/RouteGuard"
import { Button } from "@/components/ui/button"
import { PageLoader } from "@/components/ui/spinner"
import { AddSectionPicker } from "@/components/report/AddSectionPicker"
import { AiLoadingScreen } from "@/components/report/AiLoadingScreen"
import { DepartmentCoverage } from "@/components/report/DepartmentCoverage"
import { PlanBuildLoader } from "@/components/report/PlanBuildLoader"
import { PlanSectionGrid } from "@/components/report/PlanSectionGrid"
import { ConceptMessagesSummary } from "@/components/report/ConceptMessagesSummary"
import { SuggestedThemesEditor } from "@/components/report/SuggestedThemesEditor"
import {
  useBuildPlan,
  useDraftFindings,
  useLockPlan,
  usePMCycleSections,
  usePlan,
  useSetFeeders,
  useSetSourceMode,
} from "@/hooks/useReportBuilder"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useCycleShares } from "@/hooks/useShare"
import { useAuth } from "@/contexts/AuthContext"
import { kickedOffWithoutClient } from "@/lib/api/share"
import { ClientSignoffGate } from "@/components/pm/ClientSignoffGate"
import {
  DepartmentAddedDialog,
  departmentsNotApproved,
  questionsHref,
} from "@/components/pm/DepartmentAddedNotice"
import { pmApi, type AreaOfFocus, type SuggestedTheme } from "@/lib/api/pm"
import { QUERY_KEYS } from "@/lib/constants"
import {
  applyPending,
  isThemeSection,
  mergePending,
  takesWritingStyle,
  type PendingSourceChange,
  type PendingSources,
} from "@/lib/pendingSectionSources"
import { isReportGeneratedSection } from "@/lib/section-filters"
import { cn, formatDateTime } from "@/lib/utils"
import type {
  ContentLanguage,
  CycleReportSection,
  FeederMapEntry,
  PlanResponse,
} from "@/types"

type Step = 1 | 2

// Start Building is the only wait on this page: it writes the sources the
// PM picked on step 1, freezes the plan, then drafts every eligible section.
// Each entry is a step that actually happens — an opening "checking the plan is
// editable" and a closing "refreshing the plan" were dropped because the first
// is a guard inside each write and the second is a cache invalidation nobody
// waits on. Both claimed work that was not happening.
const BUILD_MILESTONES = [
  "Saving the sources you picked",
  "Locking the report plan",
  "Writing each AI section",
]

type Phase = "idle" | "saving" | "locking" | "generating" | "done"

// Which checklist row is lit for each phase, rather than inferring it from a
// percentage — the phases are known here, so guessing would only be wrong.
const PHASE_MILESTONE: Record<Phase, number> = {
  idle: 0,
  saving: 0,
  locking: 1,
  generating: 2,
  done: 2,
}

export default function PlanReviewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      <PlanShell cycleId={id} />
    </RouteGuard>
  )
}

interface PMDashboardData {
  cycle?: {
    cycle_name?: string
    content_language?: ContentLanguage
    areas_of_focus?: AreaOfFocus[] | null
    suggested_themes?: SuggestedTheme[] | null
  }
  departments?: Array<{ department_code: string; department_name: string; status?: string }>
}

function PlanShell({ cycleId }: { cycleId: string }) {
  // The step is mirrored into the URL so history remembers it: the builder's
  // back arrow returns here, and without this the PM always landed on Sections
  // rather than the Themes step they actually left from.
  //
  // Written with history.replaceState — the shallow update Next documents for
  // App Router — rather than router.replace. Going through the router would
  // re-render this tree, and it is holding the PM's unsaved source picks.
  // replace, not push, so stepping through the wizard doesn't bury the page
  // they arrived from under extra history entries.
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [step, setStepState] = useState<Step>(
    searchParams.get("step") === "2" ? 2 : 1,
  )
  const setStep = (next: Step) => {
    setStepState(next)
    window.history.replaceState(
      null,
      "",
      next === 2 ? `${pathname}?step=2` : pathname,
    )
  }
  // Source edits live here, not on the server, until Start Building writes
  // them. PlanShell owns them because they outlive step 1: the PM can move to
  // Themes and back with picks still unsaved, and every way out of the page has
  // to warn about them.
  const [pending, setPending] = useState<PendingSources>({})
  // The "department added" dialog is saving the picks before it moves on.
  const [leaving, setLeaving] = useState(false)
  const setFeeders = useSetFeeders(cycleId)
  const setSourceMode = useSetSourceMode(cycleId)

  // Source edits only exist in this component until Start Building writes them,
  // so a reload or tab close would silently drop them. The browser shows its own
  // generic prompt; the text here is ignored by every modern browser.
  const unsavedCount = Object.keys(pending).length
  useEffect(() => {
    if (unsavedCount === 0) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [unsavedCount])
  // The lock is authoritative on the server (`plan.sections_locked`). Once set,
  // the blueprint is frozen one-way: no reordering, removing, source editing,
  // theme/headline edits, or regeneration. There is no unlock. Locking now
  // happens at "Start Building" (see StartBuildingAction), not when advancing.

  const planQuery = usePlan(cycleId)
  const sectionsQuery = usePMCycleSections(cycleId)
  const dashboardQuery = usePMCycleDashboard(cycleId)
  const pmDataRaw = dashboardQuery.data
  const pmData = pmDataRaw as PMDashboardData | undefined
  // An admin added a department while the PM was here. The dashboard polls,
  // so this turns on by itself; the dialog below explains it.
  const waiting = departmentsNotApproved(pmData?.departments)

  // The builder is reached by consenting on the findings page, which locks the
  // findings. Typing this address would otherwise walk straight past both the
  // consent and any finding still unresolved, which is the whole point of the
  // check — so an unconsented cycle is sent back.
  const findingsQuery = useDraftFindings(cycleId)
  const router = useRouter()
  const consented = !!findingsQuery.data?.locked_at

  // spark_internal ONLY: Spark may start the departments before the client
  // signs off the areas of focus. The report is written around that choice,
  // so this screen waits for it. For every other role the shares are never
  // even fetched (empty id disables the query) and nothing changes.
  const { user } = useAuth()
  const isSpark = user?.role === "spark_internal"
  const sharesQuery = useCycleShares(isSpark ? cycleId : "")
  const areasShare = sharesQuery.data?.areas
  // Adding a department clears the findings consent. The PM must then see the
  // dialog, not a silent jump to the findings page, and once that department
  // is approved (or removed) the PM must go back through the findings page,
  // where its draft gets analyzed.
  //
  // Neither query is guaranteed fresh: the findings only reload when the PM
  // comes back to this tab, the department list every 5 s. Deciding on one of
  // them while the other is old either drops the dialog (unsaved picks lost)
  // or keeps the PM here with consent that no longer exists. So whenever the
  // consent or the waiting count changes, read both fresh and decide on those:
  // no consent + nobody waiting -> findings page; somebody waiting -> dialog.
  const refetchDashboard = dashboardQuery.refetch
  const refetchFindings = findingsQuery.refetch
  const waitingCount = waiting.length
  useEffect(() => {
    if (findingsQuery.isLoading) return
    let cancelled = false
    Promise.all([refetchFindings(), refetchDashboard()]).then(([findings, dashboard]) => {
      if (cancelled) return
      const freshConsent = !!findings.data?.locked_at
      const freshWaiting = departmentsNotApproved(
        (dashboard.data as PMDashboardData | undefined)?.departments,
      )
      if (!freshConsent && freshWaiting.length === 0) {
        router.replace(`/pm/cycles/${cycleId}/findings`)
      }
    })
    return () => {
      cancelled = true
    }
  }, [
    findingsQuery.isLoading,
    consented,
    waitingCount,
    refetchFindings,
    refetchDashboard,
    router,
    cycleId,
  ])

  if (planQuery.isLoading || sectionsQuery.isLoading || findingsQuery.isLoading) {
    return <PageLoader />
  }
  if (!consented && waiting.length === 0) return <PageLoader />
  if (isSpark && sharesQuery.isLoading) return <PageLoader />
  if (isSpark && areasShare && kickedOffWithoutClient(areasShare)) {
    return <ClientSignoffGate cycleId={cycleId} share={areasShare} />
  }

  const cycleName = pmData?.cycle?.cycle_name
  // Arabic cycles render section/theme titles right-to-left.
  const isRtl = pmData?.cycle?.content_language === "arabic"
  const departments = (pmData?.departments ?? []).map((d) => ({
    department_code: d.department_code,
    department_name: d.department_name,
  }))
  // Areas of focus chosen during the Strategic Brief flow (persisted on the cycle).
  const areasOfFocus = pmData?.cycle?.areas_of_focus ?? []
  const suggestedThemes = pmData?.cycle?.suggested_themes ?? []

  const plan = planQuery.data
  // Only a plan we don't have is missing. A failed reload keeps the last one
  // (react-query holds its data on error); treating that error as "no plan"
  // threw away the Start Building loader mid-run.
  const planMissing = !plan || plan.plan_generated_at === null

  if (planMissing) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-7">
        <PlanHeader cycleId={cycleId} cycleName={cycleName} right={null} />
        <EmptyPlan cycleId={cycleId} />
      </div>
    )
  }

  const sections = [...(sectionsQuery.data ?? [])]
    .filter((s) => !isReportGeneratedSection(s))
    .sort((a, b) => a.display_order - b.display_order)
  const sectionsLocked = plan.sections_locked
  // One merged view of the sources, used by the cards, the counter and the
  // coverage strip alike, so an unsaved tick shows everywhere at once.
  const feeders = applyPending(plan.feeders ?? [], sections, pending)
  const needsSource = countSectionsNeedingFeeders(feeders, sections)
  // A different question from needsSource. That one asks which departments feed a
  // section; this asks how it is produced at all. A section the extraction-time
  // classifier was not confident about arrives with nothing chosen, and the PM has to
  // decide before the plan can advance. Counted against the MERGED view for the same
  // reason the sources are: a mode picked a moment ago but not yet written is chosen.
  const needsMode = sections.filter(
    (s) => !s.mode_confirmed && !pending[s.section_code]?.mode,
  ).length
  // Every AI-written section needs a writing style before the plan can lock.
  const needsStyle = countSectionsNeedingStyle(feeders, sections, pending)
  const canLockSections =
    needsSource === 0 && needsMode === 0 && needsStyle === 0 && sections.length > 0
  const hasUnsaved = Object.keys(pending).length > 0
  // Once building has started no department can be added, so no dialog.
  const showDepartmentAdded = !sectionsLocked && waiting.length > 0

  const onPendingChange = (
    sectionCode: string,
    change: PendingSourceChange,
  ) => {
    const section = sections.find((x) => x.section_code === sectionCode)
    if (!section) return
    // Compared against the saved map, so an edit that returns a section to its
    // stored value drops out of `pending` entirely.
    const entry = (plan.feeders ?? []).find(
      (f) => f.section_code === sectionCode,
    )
    setPending((prev) => mergePending(prev, section, entry, change))
  }

  // Write every unsaved source edit. Called from Start Building, not from
  // Continue: moving between the two steps changes nothing on the server, so
  // making the PM wait there bought nothing. The one unavoidable wait is the
  // build, and this now happens inside it.
  //
  // A few sections at a time (SECTION_SAVES_AT_ONCE), each one in order inside
  // itself: the mode must land before the feeders (switching to extract clears
  // them server-side). One at a time took minutes for a 20-section plan on a
  // slow server, and a single slow save timed the whole run out.
  //
  // Returns true when everything landed; false leaves the unsaved edits that
  // did not land in place, so the caller can stop and the PM can retry without
  // re-picking.
  const saveSources = async (
    onProgress?: (done: number, total: number) => void,
  ): Promise<boolean> => {
    if (!hasUnsaved) return true
    const count = Object.keys(pending).length
    onProgress?.(0, count)
    const remaining: PendingSources = { ...pending }
    let done = 0

    const saveOne = async ([sectionCode, change]: [string, PendingSourceChange]) => {
      if (change.mode) {
        await setSourceMode.mutateAsync({ sectionCode, mode: change.mode })
      }
      // Only narrative and analyze sections take feeders — set_section_feeders
      // refuses every other mode outright. Testing for "not extract" let a
      // manual/attach/auto section through, that write 409'd, and the whole Start
      // Building run stopped on it: the PM could neither save nor proceed, with
      // nothing on screen saying which section was at fault. Allow-list the two
      // modes the backend accepts, so a mode that cannot hold feeders is skipped
      // rather than fatal.
      const finalMode =
        change.mode ??
        (plan.feeders ?? []).find((f) => f.section_code === sectionCode)?.mode ??
        sections.find((s) => s.section_code === sectionCode)?.mode
      const takesFeeders = finalMode === "generate" || finalMode === "analyze"
      // The style rides on the feeders call — one request per section. Only
      // AI-written and analyze sections have one; the backend refuses it on
      // any other mode. For analyze, that same call re-runs the analysis, so
      // the findings are rewritten in the chosen style.
      const writingStyle = takesWritingStyle(
        finalMode,
        sections.find((s) => s.section_code === sectionCode)?.ai_allowed ?? true,
      )
        ? change.writing_style
        : undefined
      if ((change.feeders || writingStyle) && takesFeeders) {
        await setFeeders.mutateAsync({
          sectionCode,
          // A style-only change resends the departments the section already has.
          departmentCodes:
            change.feeders ??
            (plan.feeders ?? []).find((f) => f.section_code === sectionCode)
              ?.departments ??
            [],
          writingStyle,
        })
      }
      delete remaining[sectionCode]
      done += 1
      onProgress?.(done, count)
    }

    let failed = false
    await runFewAtATime(Object.entries(pending), SECTION_SAVES_AT_ONCE, async (entry) => {
      try {
        await saveOne(entry)
      } catch {
        // The mutation already toasted the reason; the section stays unsaved.
        failed = true
      }
    })
    setPending(failed ? remaining : {})
    return !failed
  }

  /** Saves any unsaved source picks, then opens Generated Questions. */
  const goToQuestions = async () => {
    setLeaving(true)
    const saved = await saveSources()
    if (!saved) {
      // The failed save already toasted why; the picks stay on screen.
      setLeaving(false)
      return
    }
    router.push(questionsHref(cycleId))
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      {showDepartmentAdded && (
        <DepartmentAddedDialog names={waiting} onGo={goToQuestions} going={leaving} />
      )}
      <PlanHeader
        cycleId={cycleId}
        cycleName={cycleName}
        confirmLeave={hasUnsaved}
        right={
          <p className="hidden max-w-xs text-right text-sm text-slate-500 lg:block">
            Edit anything here — the build uses your revisions.
          </p>
        }
      />

      {/* A department joined after this plan was made: its sources were picked
          without it. Kept as a notice, not a rebuild, so the PM's edits stay. */}
      {!sectionsLocked && (plan.departments_added_after_plan?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <p className="font-semibold">
            {plan.departments_added_after_plan!.join(", ")}{" "}
            {plan.departments_added_after_plan!.length === 1 ? "was" : "were"} added after this plan was made.
          </p>
          <p className="mt-1">
            Add {plan.departments_added_after_plan!.length === 1 ? "it" : "them"} as a source to the
            sections {plan.departments_added_after_plan!.length === 1 ? "it" : "they"} should feed.
            Start Building waits until every department is approved.
          </p>
        </div>
      )}

      <StepIndicator
        step={step}
        canAdvance={canLockSections}
        onStep={(s) => {
          // Both directions are free: nothing is written until Start Building.
          if (s === 1) setStep(1)
          else if (s === 2 && canLockSections) setStep(2)
        }}
      />

      {step === 1 ? (
        <SectionsStep
          cycleId={cycleId}
          sections={sections}
          feeders={feeders}
          departments={departments}
          needsSource={needsSource}
          needsMode={needsMode}
          needsStyle={needsStyle}
          locked={sectionsLocked}
          lockedAt={plan.sections_locked_at}
          isRtl={isRtl}
          onPendingChange={onPendingChange}
          onContinue={() => setStep(2)}
          pending={pending}
        />
      ) : (
        <ThemesStep
          cycleId={cycleId}
          plan={plan}
          feeders={feeders}
          saveSources={saveSources}
          hasUnsaved={hasUnsaved}
          sections={sections}
          areasOfFocus={areasOfFocus}
          suggestedThemes={suggestedThemes}
          locked={sectionsLocked}
          isRtl={isRtl}
          onBack={() => setStep(1)}
          pending={pending}
        />
      )}
    </div>
  )
}

// ─────────────────────────── Header ───────────────────────────

function PlanHeader({
  cycleId,
  cycleName,
  right,
  confirmLeave,
}: {
  cycleId: string
  cycleName: string | undefined
  right: React.ReactNode
  /** Unsaved source edits would be lost — ask before navigating away. */
  confirmLeave?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-4">
        <Link
          href={`/pm/cycles/${cycleId}`}
          onClick={(e) => {
            if (!confirmLeave) return
            // beforeunload does not fire on a client-side route change, so the
            // back arrow needs its own guard.
            if (
              !window.confirm(
                "Your source changes haven't been saved yet. Leave without saving?",
              )
            ) {
              e.preventDefault()
            }
          }}
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
          aria-label="Back to cycle"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            Review the plan before we build
          </p>
          <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            {cycleName ?? "Untitled cycle"}
          </h1>
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

// ─────────────────────────── Step Indicator ───────────────────────────

function StepIndicator({
  step,
  canAdvance,
  onStep,
}: {
  step: Step
  canAdvance: boolean
  onStep: (s: Step) => void
}) {
  const step1State: BubbleState = step === 1 ? "active" : "complete"
  const step2State: BubbleState =
    step === 2 ? "active" : canAdvance ? "available" : "locked"

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
      <ol className="flex items-center gap-3">
        <StepBubble
          n={1}
          icon={Layers}
          label="Sections"
          sublabel="Review & source"
          state={step1State}
          onClick={() => onStep(1)}
        />
        <StepConnector active={step === 2 || canAdvance} />
        <StepBubble
          n={2}
          icon={Palette}
          label="Themes"
          sublabel="Confirm the narrative"
          state={step2State}
          onClick={() => onStep(2)}
        />
      </ol>
    </div>
  )
}

type BubbleState = "active" | "complete" | "available" | "locked"

function StepBubble({
  n,
  icon: Icon,
  label,
  sublabel,
  state,
  onClick,
}: {
  n: number
  icon: React.ComponentType<{ className?: string }>
  label: string
  sublabel: string
  state: BubbleState
  onClick: () => void
}) {
  const isLocked = state === "locked"
  return (
    <li className="min-w-0 shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={isLocked}
        className={cn(
          "flex items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors",
          state === "active" && "bg-indigo-50",
          (state === "available" || state === "complete") && "hover:bg-slate-50",
          isLocked && "cursor-not-allowed opacity-60",
        )}
      >
        <span
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-all",
            state === "active" && "bg-indigo-600 text-white",
            state === "complete" && "bg-emerald-500 text-white",
            state === "available" && "bg-slate-100 text-slate-600",
            isLocked && "bg-slate-100 text-slate-400",
          )}
        >
          {state === "complete" ? (
            <Check className="h-4 w-4" strokeWidth={3} />
          ) : isLocked ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <span className="tabular-nums">{n}</span>
          )}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                state === "active" ? "text-indigo-600" : "text-slate-400",
              )}
            />
            <span
              className={cn(
                "truncate text-sm font-semibold",
                state === "active" ? "text-slate-900" : "text-slate-700",
              )}
            >
              {label}
            </span>
          </span>
          <span className="block truncate text-xs text-slate-400">
            {sublabel}
          </span>
        </span>
      </button>
    </li>
  )
}

function StepConnector({ active }: { active: boolean }) {
  return (
    <li
      aria-hidden
      className={cn(
        "h-px flex-1 transition-colors",
        active ? "bg-indigo-300" : "bg-slate-200",
      )}
    />
  )
}

// ─────────────────────────── Step 1: Sections ───────────────────────────

function SectionsStep({
  cycleId,
  sections,
  feeders,
  departments,
  needsSource,
  needsMode,
  needsStyle,
  locked,
  lockedAt,
  isRtl,
  onPendingChange,
  pending,
  onContinue,
}: {
  cycleId: string
  sections: CycleReportSection[]
  feeders: FeederMapEntry[]
  departments: Array<{ department_code: string; department_name: string }>
  needsSource: number
  needsMode: number
  needsStyle: number
  locked: boolean
  lockedAt: string | null
  isRtl: boolean
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  pending: PendingSources
  onContinue: () => void
}) {
  const canLock =
    needsSource === 0 && needsMode === 0 && needsStyle === 0 && sections.length > 0

  return (
    <section className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Report sections</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {locked
              ? "Sections are locked — reordering, sources, and removal are disabled."
              : "Choose how each section is produced, assign a department source to the AI-written ones, drag to reorder, and add optional sections."}
          </p>
        </div>
        <div className="shrink-0 text-sm tabular-nums text-slate-400">
          {sections.length} total
          {!locked && needsMode > 0 && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              {needsMode} need a mode
            </span>
          )}
          {!locked && needsSource > 0 && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              {needsSource} need a source
            </span>
          )}
          {!locked && needsStyle > 0 && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              {needsStyle} need a writing style
            </span>
          )}
        </div>
      </div>

      <DepartmentCoverage
        departments={departments}
        feeders={feeders}
        isRtl={isRtl}
      />

      <PlanSectionGrid
        cycleId={cycleId}
        sections={sections}
        feeders={feeders}
        departments={departments}
        onPendingChange={onPendingChange}
        pending={pending}
        readOnly={locked}
        isRtl={isRtl}
      />

      <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
        {locked ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-slate-500">
            <Lock className="h-4 w-4" />
            Sections locked
            {lockedAt ? ` on ${formatDateTime(lockedAt)}` : ""} — sources and
            structure can&apos;t be changed.
          </span>
        ) : (
          <AddSectionPicker cycleId={cycleId} departments={departments} />
        )}
        <div className="flex items-center gap-3">
          {locked ? (
            <Button
              onClick={onContinue}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Continue
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          ) : (
            <>
              {!canLock && (needsSource > 0 || needsMode > 0 || needsStyle > 0) && (
                <span className="hidden text-xs text-amber-700 sm:block">
                  {needsMode > 0
                    ? "Choose how every flagged section is produced to continue."
                    : needsSource > 0
                      ? "Assign a source to every flagged section to continue."
                      : "Choose a writing style for every flagged section to continue."}
                </span>
              )}
              {/* Advancing no longer locks — the plan is locked at "Start Building". */}
              <Button
                onClick={onContinue}
                disabled={!canLock}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Continue
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────── Step 2: Themes ───────────────────────────

function ThemesStep({
  cycleId,
  plan,
  feeders,
  saveSources,
  hasUnsaved,
  sections,
  pending,
  areasOfFocus,
  suggestedThemes,
  locked,
  isRtl,
  onBack,
}: {
  cycleId: string
  plan: PlanResponse
  /** Saved sources with any still-unsaved edits merged in. */
  feeders: FeederMapEntry[]
  saveSources: (onProgress?: (done: number, total: number) => void) => Promise<boolean>
  hasUnsaved: boolean
  sections: CycleReportSection[]
  pending: PendingSources
  areasOfFocus: AreaOfFocus[]
  suggestedThemes: SuggestedTheme[]
  locked: boolean
  isRtl: boolean
  onBack: () => void
}) {
  // Selection now lives on each theme as a persisted `selected` flag (toggled +
  // saved inside the editors below). The backend reads those flags directly, so
  // this step no longer tracks selection or writes plan.themes. Once the plan is
  // locked (Start Building), both editors render view-only.
  return (
    <section className="space-y-5">
      {/* Areas of Focus with their Concept Messages, one card per area —
          view-only (both are edited on the kickoff wizard). Sits here because
          it's what the section writer is actually handed. */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
        <ConceptMessagesSummary cycleId={cycleId} areas={areasOfFocus} locked={locked} isRtl={isRtl} />
      </div>

      {/* Suggested Themes — cycle.suggested_themes: editable + AI-refine + selectable. */}
      <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
        <SuggestedThemesEditor
          cycleId={cycleId}
          themes={suggestedThemes}
          readOnly={locked}
          isRtl={isRtl}
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
        <Button
          variant="outline"
          onClick={onBack}
          className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          Back to sections
        </Button>
        <StartBuildingAction
          cycleId={cycleId}
          plan={plan}
          feeders={feeders}
          saveSources={saveSources}
          hasUnsaved={hasUnsaved}
          sections={sections}
          pending={pending}
        />
      </div>
    </section>
  )
}

// ─────────────────────────── Start Building Action ───────────────────────────

// Sections written by the AI at the same time during Start Building, and the
// pause before a failed one is tried again.
const SECTION_WRITES_AT_ONCE = 4
// Section choices saved at the same time at the start of Start Building.
const SECTION_SAVES_AT_ONCE = 4
const RETRY_PAUSE_MS = 5_000

/** Run `task` over `items`, never more than `limit` at once. */
async function runFewAtATime<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next]
      next += 1
      await task(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

function StartBuildingAction({
  cycleId,
  plan,
  feeders,
  saveSources,
  hasUnsaved,
  sections,
  pending,
}: {
  cycleId: string
  plan: PlanResponse
  feeders: FeederMapEntry[]
  saveSources: (onProgress?: (done: number, total: number) => void) => Promise<boolean>
  hasUnsaved: boolean
  sections: CycleReportSection[]
  pending: PendingSources
}) {
  const router = useRouter()
  const qc = useQueryClient()
  const lockPlan = useLockPlan(cycleId)
  // Writing the sections is an AI step. Without the credits the plan still
  // locks and the builder opens (it's the way on); only the auto-writing waits.
  const sectionCredits = useAiStep("annual.section")
  const alreadyLocked = plan.sections_locked
  // Reads the merged sources, not the saved ones: a section whose department was
  // picked a moment ago but not yet written is still sourced.
  const needsSource = countSectionsNeedingFeeders(feeders, sections)
  const disabled =
    needsSource > 0 ||
    sections.some((s) => !s.mode_confirmed && !pending[s.section_code]?.mode) ||
    countSectionsNeedingStyle(feeders, sections, pending) > 0

  // One wait, three phases. Saving runs first because locking freezes the
  // blueprint — set_section_feeders asserts the plan is unlocked, so a source
  // written after the lock would 409.
  const [phase, setPhase] = useState<Phase>("idle")
  const [saved, setSaved] = useState({ done: 0, total: 0 })
  const [total, setTotal] = useState(0)
  const [completed, setCompleted] = useState(0)
  const [failed, setFailed] = useState(0)

  const patchSection = (updated: CycleReportSection) => {
    qc.setQueryData<CycleReportSection[]>(
      QUERY_KEYS.PM_CYCLE_SECTIONS(cycleId),
      (old) => {
        if (!old) return old
        return old.map((s) =>
          s.section_code === updated.section_code ? updated : s,
        )
      },
    )
  }

  const eligibleToGenerate = sections.filter((s) => {
    // The merged map is authoritative for mode too — a section switched to
    // extract a moment ago must not be queued for AI drafting.
    const entry = feeders.find((f) => f.section_code === s.section_code)
    const mode = entry?.mode ?? s.mode
    if (mode !== "generate") return false
    // Never invoke the AI for manual sections — the PM writes those directly.
    if (!s.ai_allowed) return false
    if (s.status !== "pending") return false
    // Theme Rationale has no departments — it is written from the theme.
    if (isThemeSection(s.section_code)) return true
    return (entry?.departments.length ?? 0) > 0
  })

  // Nothing left for this button to do: the plan is already frozen, no source
  // edits are waiting, and every eligible section has been drafted. All that is
  // left is to open the builder — so the button says so and goes straight there.
  // Once locked, nothing on the plan can be edited (the pickers are read-only
  // and the server refuses every save), so any "unsaved" edit left over from
  // before the lock is stale and must never be sent.
  const saveBeforeLock = hasUnsaved && !alreadyLocked
  const nothingToDo = alreadyLocked && eligibleToGenerate.length === 0

  const goToBuilder = () => {
    if (failed > 0) {
      toast.error(
        `${failed} section${failed === 1 ? "" : "s"} failed to generate. You can retry from the builder.`,
      )
    }
    router.push(`/pm/cycles/${cycleId}/build`)
  }

  const onStart = async () => {
    // Revisiting a finished plan has nothing to write, freeze or draft, so go
    // straight to the builder. Showing a loader for a run with no work in it
    // would be theatre.
    if (nothingToDo) {
      goToBuilder()
      return
    }

    // 1. Write the sources the PM picked on step 1. Stop here if any failed —
    //    locking on top of a half-written plan would freeze the wrong thing.
    if (saveBeforeLock) {
      setPhase("saving")
      const ok = await saveSources((done, totalToSave) =>
        setSaved({ done, total: totalToSave }),
      )
      if (!ok) {
        setPhase("idle")
        return
      }
    }

    // 2. The one-way blueprint freeze.
    if (!alreadyLocked) {
      setPhase("locking")
      try {
        await lockPlan.mutateAsync()
      } catch {
        setPhase("idle") // the hook already surfaced the error
        return
      }
    }

    // 3. Draft every eligible section.
    const work = eligibleToGenerate
    if (work.length > 0 && sectionCredits.reason) {
      toast.error("Sections weren't written", { description: sectionCredits.reason })
    }
    if (work.length === 0 || sectionCredits.blocked) {
      goToBuilder()
      return
    }
    setPhase("generating")
    setTotal(work.length)
    setCompleted(0)
    setFailed(0)

    // At most SECTION_WRITES_AT_ONCE at a time: all at once (12+ large AI
    // requests in one burst) went over the AI provider's per-minute limit and
    // a section failed. A section that fails is tried once more at the end,
    // after a pause, before it counts as failed.
    const failedFirst: typeof work = []
    await runFewAtATime(work, SECTION_WRITES_AT_ONCE, async (s) => {
      try {
        const updated = await pmApi.generateSection(cycleId, s.section_code)
        patchSection(updated)
        setCompleted((c) => c + 1)
      } catch {
        failedFirst.push(s)
      }
    })
    if (failedFirst.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS))
      await runFewAtATime(failedFirst, SECTION_WRITES_AT_ONCE, async (s) => {
        try {
          const updated = await pmApi.generateSection(cycleId, s.section_code)
          patchSection(updated)
          setCompleted((c) => c + 1)
        } catch {
          setFailed((f) => f + 1)
        }
      })
    }
    setPhase("done")
  }

  if (phase !== "idle") {
    const done = phase === "done"
    // Progress across the whole run, not just the drafting: with nothing to
    // save the first phase completes instantly, which is honest.
    const percent = done
      ? 100
      : phase === "generating" && total > 0
        ? Math.round((completed / total) * 100)
        : phase === "locking"
          ? 10
          : saved.total > 0
            ? Math.round((saved.done / saved.total) * 10)
            : 0

    return (
      <div className="fixed inset-0 z-[1400] overflow-y-auto">
        <AiLoadingScreen
          title="Building your report"
          subtitle={
            phase === "generating" && total > 0
              ? `Writing ${Math.min(completed + 1, total)} of ${total} sections from your department content.`
              : "Saving your choices, then drafting each section from your department content."
          }
          milestones={BUILD_MILESTONES}
          activeMilestone={PHASE_MILESTONE[phase]}
          showProgress={false}
          controlledProgress={percent}
          done={done}
          doneTitle="Your report is ready to review"
          doneSubtitle={
            failed > 0
              ? `Wrote ${completed} of ${total} sections. Opening the builder.`
              : "Opening the builder so you can review and lock."
          }
          onDone={goToBuilder}
        />
      </div>
    )
  }

  return (
    <Button
      disabled={disabled || lockPlan.isPending}
      onClick={onStart}
      className="bg-indigo-600 text-white hover:bg-indigo-700"
      title={
        disabled
          ? "Assign a department to each flagged section before building."
          : nothingToDo
            ? "Open the builder — this plan is already locked and drafted"
            : eligibleToGenerate.length > 0 && sectionCredits.reason
              ? `Opens the builder without writing the sections: ${sectionCredits.reason}`
            : eligibleToGenerate.length > 0
              ? `Auto-generate ${eligibleToGenerate.length} narrative section${eligibleToGenerate.length === 1 ? "" : "s"} then open the builder`
              : undefined
      }
    >
      {nothingToDo ? "Continue" : "Start Building"}
      <ArrowRight className="ml-1.5 h-4 w-4" />
    </Button>
  )
}

// ─────────────────────────── Empty Plan ───────────────────────────

function EmptyPlan({ cycleId }: { cycleId: string }) {
  const build = useBuildPlan(cycleId)

  // Fire once, on arrival. The PM has just consented to open the builder, so
  // asking them to press Generate is a second confirmation of a decision they
  // already made — and the page behind the button is empty either way.
  //
  // The ref, not `build.isPending`, is what makes it once: pending is false on
  // the render that schedules the call, and React runs effects twice in dev.
  // Without it this bills two AI runs on every arrival.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    build.mutate()
    // build is a stable mutation object; re-running on its identity would
    // defeat the guard's purpose anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (build.isPending) return <PlanBuildLoader />

  // Only reached if the automatic run failed — the card becomes the retry.
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-10 shadow-sm">
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50">
          <Sparkles className="h-7 w-7 text-indigo-600" />
        </div>
        <h2 className="mb-1.5 text-lg font-bold text-slate-900">
          {build.isError ? "Couldn't build the plan" : "Report theme and outline"}
        </h2>
        <p className="mb-5 text-sm text-slate-500">
          {build.isError
            ? "The run didn't finish. Make sure at least one department session is approved, then try again."
            : "We'll run two AI passes over your approved department content to propose a headline, themes, and per-section feeders. This usually takes 30–60 seconds."}
        </p>
        <Button
          onClick={() => build.mutate()}
          disabled={build.isPending}
          size="lg"
          className="bg-indigo-600 text-white hover:bg-indigo-700"
        >
          {build.isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Generating…
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              {build.isError ? "Try again" : "Generate"}
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

/**
 * AI-written sections with no writing style chosen yet (saved or staged).
 *
 * The same sections the card shows the style picker on: effective mode
 * 'generate' and AI allowed. The backend's lock_plan refuses on the same rule,
 * so the plan can't be locked from a stale tab either.
 */
function countSectionsNeedingStyle(
  feeders: FeederMapEntry[] | undefined,
  sections: CycleReportSection[],
  pending: PendingSources,
): number {
  const feederByCode = new Map((feeders ?? []).map((f) => [f.section_code, f]))
  return sections.filter((s) => {
    const change = pending[s.section_code]
    const mode = change?.mode ?? feederByCode.get(s.section_code)?.mode ?? s.mode
    if (!takesWritingStyle(mode, s.ai_allowed)) return false
    return !(change?.writing_style ?? s.writing_style)
  }).length
}

function countSectionsNeedingFeeders(
  feeders: FeederMapEntry[] | undefined,
  sections: CycleReportSection[],
): number {
  // Iterate the sections themselves — a generate section with no feeder entry at
  // all still needs a source, so counting only feeder rows would miss it.
  const feederByCode = new Map((feeders ?? []).map((f) => [f.section_code, f]))
  return sections.filter((s) => {
    const entry = feederByCode.get(s.section_code)
    // The feeder map's mode is authoritative (a mode switch lands there first).
    // Generate and analyze sections require department feeders; extract is
    // sourced by its document, and manual/attach/auto by the PM — the mode test
    // below covers all of those.
    //
    // Deliberately NOT gated on ai_allowed. That was here to skip manual
    // sections, but it also skipped analyze sections flagged ai_allowed=false —
    // financial_highlights and five_year_summary are exactly that, and they do
    // read department digests. Their cards said "Needs a source" while this
    // counter returned 0, so Continue stayed enabled on an unsourced plan.
    const mode = entry?.mode ?? s.mode
    if (mode !== "generate" && mode !== "analyze") return false
    // Theme Rationale is written from the theme; it has no departments to need.
    if (isThemeSection(s.section_code)) return false
    return (entry?.departments.length ?? 0) === 0
  }).length
}
