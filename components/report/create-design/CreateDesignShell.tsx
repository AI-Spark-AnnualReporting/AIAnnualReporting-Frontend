"use client"

/**
 * The page designer.
 *
 * Two panes, the same frame the Report Builder uses: sections on the left,
 * the templates for the selected page on the right. Clicking a card renders
 * that page for real; choosing one saves it.
 *
 * The extraction run is mounted from here rather than from the button that
 * leads here, so the screen can heal itself — see CreateDesignExtractRun.
 *
 * The Portrait | Landscape switch in the header decides which of a page's two
 * picks everything below reads. Portrait is the screen as it always was;
 * landscape offers the three landscape templates, never auto-picks, and shows
 * a card for a page with no landscape pick (it prints in the plain layout).
 * The cover and contents page have a landscape pick of their own too, saved
 * beside the portrait one.
 */

import { useAiStep } from "@/hooks/useAiStep"
import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import {
  ArrowLeft, Code2, Globe, Layers, ListChecks, Loader2, Palette, PanelLeftClose, PanelLeftOpen,
  RefreshCw,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PageLoader } from "@/components/ui/spinner"
import {
  useApplyLandscapeToAll, useCycleDesign, useExtractSection, useRecheckCustomTemplate,
  useSetTemplate,
} from "@/hooks/useCreateDesign"
import { useDesignPrewarm } from "@/hooks/useDesignPrewarm"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import {
  useApplyAllStatus, useStartApplyAll, useStopApplyAll, useUndoApplyAll,
} from "@/hooks/useApplyAll"
import type { ApplyAllStatus } from "@/lib/api/createDesign"
import {
  badgeText, finishedText, isBeingFitted, isRunning, sectionApplyState, undoText,
} from "@/lib/applyToAll"
import { annualDesignApi } from "@/lib/api/annual-design"
import { isAuthError } from "@/lib/api/client"
import type {
  CustomTemplateStatus, CycleDesign, DesignOption, DesignUnit,
} from "@/lib/api/createDesign"
import { cacheKey, peek, revokeCycle, revokeSection } from "@/lib/createDesignCache"
import {
  CUSTOM_TEMPLATE_KEY, SHOW_CUSTOM_TEMPLATES, customTemplateFor, paperFor, renderTemplateTag,
} from "@/lib/customTemplate"
import {
  applyToAllLabel, countPicked, keyUnlessRetired, LANDSCAPE_OPENER_NAMES, LANDSCAPE_TEMPLATE_SHORT_NAMES,
  landscapeAppliedText, landscapeCoverKey, landscapeKeyToApply, landscapeOpenerChoice,
  landscapeOptions, landscapeTocKey, orientationOf,
  pageFormatOf, pickedKey, PORTRAIT_OPENER_NAMES, portraitOpenerChoice, RETIRED_TEMPLATES,
  sectionOpenerChoice,
  sectionOpenerOptions, selectionForPageFormat, type LandscapeFormat, type Orientation,
  type PageFormat,
} from "@/lib/orientation"
import {
  DesignDialog, DESIGN_CATALOGUE_KEY, reportDesignKey, type CustomizeTab,
} from "@/components/report/design/DesignDialog"
import type { DesignSelection } from "@/types/report-design"

import { CreateDesignExtractRun } from "./CreateDesignExtractRun"
import { ApplyAllBanner } from "./ApplyAllBanner"
import { ApplyToAllDialog } from "./ApplyToAllDialog"
import type { ApplyBadge } from "./CreateDesignRail"
import { CreateDesignRail, type RailSelection } from "./CreateDesignRail"
import { CustomTemplatePanel } from "./CustomTemplatePanel"
import { OrientationToggle } from "./OrientationToggle"
import { DesignDownloadButton } from "./DesignDownloadButton"
import { designDownloadGaps, type DesignGap } from "@/lib/designDownload"
import { cardClickAction } from "@/lib/sectionText"
import { PageRenderPanel } from "./PageRenderPanel"
import { PreviewAllPanel } from "./PreviewAllPanel"
import { SectionTitlePagePicker } from "./SectionTitlePagePicker"
import { TemplateCardGrid } from "./TemplateCardGrid"
import { TEMPLATE_NAMES } from "./TemplateMini"
import { CoverDesignPanel } from "./CoverDesignPanel"
import { TocDesignPanel } from "./TocDesignPanel"
import { UnitJsonPanel } from "./UnitJsonPanel"

// Mirrors the engine's template list. Appended to a section's saved cards so
// the column always offers every choice, even when the recommendation lookup
// failed. Never drawn on its own: a page with no pick shows the plain layout.
const FALLBACK_OPTIONS = [
  "narrative_text_heavy",
  "narrative_with_stats",
  "kpi_stat_grid",
  "statement_letter",
  "executive_statement",
  "editorial_alternating",
  "editorial_movements",
  "editorial_columns",
  "statement_stat_rail",
  "stat_tiles",
  "photo_panel",
  "people_grid",
  "borderless_table",
  "grid_table",
  "striped_table",
  "zebra_table",
].map((key) => ({
  key,
  recommended: false,
  reason: null,
  counts: {},
  dropped: {},
}))

/**
 * A section's saved cards plus any template it does not list.
 *
 * The options are stored when a section is extracted, so a section laid out
 * before a template existed never offers it — Chairman's Statement showed five
 * cards after Executive statement and Editorial were added. The missing ones
 * are appended without counts (those need a re-extract); clicking one still
 * draws the real page.
 */
function withEveryTemplate(options: DesignOption[]): DesignOption[] {
  // Older sections stored a card for a template that has since been retired.
  const current = options.filter((option) => !RETIRED_TEMPLATES.has(option.key))
  const listed = new Set(current.map((option) => option.key))
  const missing = FALLBACK_OPTIONS.filter((option) => !listed.has(option.key))
  return [...current, ...missing]
}

/** The toast after a custom template is saved: how many of the PM's wishes it met. */
function customDoneMessage(status: CustomTemplateStatus): string {
  // The panel also follows an adjustment that was going when it opened.
  if (status.kind === "adjust") return "Template adjusted. It's now used for this section."
  const total = status.wishes_total ?? 0
  const met = status.wishes_met ?? 0
  if (!total) return "Custom template ready. It's now used for this section."
  if (met >= total) return `Custom template ready: all ${total} of your wishes are met.`
  return `Custom template ready: ${met} of ${total} wishes met. The page lists what it couldn't do.`
}

/** The card for the page's own custom template. It holds everything by design. */
const CUSTOM_OPTION: DesignOption = {
  key: CUSTOM_TEMPLATE_KEY,
  recommended: false,
  reason: null,
  counts: {},
  dropped: {},
}

/**
 * The cards the template column offers for a page in one orientation.
 *
 * The page's custom template comes first when it has one for the sheet on
 * screen — it was made for this section, so it is the most specific choice.
 */
function cardsFor(
  unit: DesignUnit,
  orientation: Orientation,
  format: LandscapeFormat,
): DesignOption[] {
  const fixed = orientation === "landscape" ? landscapeOptions(unit.options) : withEveryTemplate(unit.options)
  if (!SHOW_CUSTOM_TEMPLATES) return fixed
  return customTemplateFor(unit, orientation, format) ? [CUSTOM_OPTION, ...fixed] : fixed
}

/**
 * The template the right-hand panel draws for a page.
 *
 * The card being looked at, else the pick, and nothing else. A page with no
 * pick prints in the plain layout (the export reads the pick only, never the
 * art director's recommendation), so drawing some template there would show a
 * page the export never prints; null shows the section's own text instead
 * (SectionTextView). The recommendation is still starred in the card grid.
 * Landscape reads the landscape pick only: falling back to a portrait key
 * would draw a page the landscape export will never print.
 *
 * @returns a template key, or null to show the section's text
 */
function templateToShow(
  unit: DesignUnit | null,
  previewKey: string | null,
  orientation: Orientation,
  format: LandscapeFormat,
): string | null {
  if (orientation === "landscape") {
    const picked = keyUnlessRetired(unit?.landscape_template_key)
    // A custom layout made for the other landscape sheet does not print on
    // this one, so it is not the page to draw. While custom templates are
    // hidden, a saved custom pick is not drawn either.
    const hidden = picked === CUSTOM_TEMPLATE_KEY && !SHOW_CUSTOM_TEMPLATES
    const usable = (picked === CUSTOM_TEMPLATE_KEY && !customTemplateFor(unit, orientation, format)) || hidden
      ? null
      : picked
    return previewKey ?? usable
  }
  // While custom templates are hidden, a saved custom pick reads like a page
  // with no pick.
  const portraitPick = unit?.template_key === CUSTOM_TEMPLATE_KEY && !SHOW_CUSTOM_TEMPLATES
    ? null
    : keyUnlessRetired(unit?.template_key)
  return previewKey ?? portraitPick ?? null
}

/** The card behind the template being drawn, for its counts and losses. */
function optionFor(
  unit: DesignUnit | null,
  templateKey: string | null,
  orientation: Orientation,
): DesignOption | null {
  if (!unit) return null
  if (templateKey === CUSTOM_TEMPLATE_KEY) return CUSTOM_OPTION
  const options = orientation === "landscape" ? landscapeOptions(unit.options) : unit.options
  return options.find((o) => o.key === templateKey) ?? null
}

/** The line under the screen title: how many sections have a design. */
function designCountText(data: CycleDesign, orientation: Orientation): string {
  if (orientation === "landscape") {
    const { picked, total } = countPicked(data.sections, "landscape")
    if (picked === total && total > 0) return `All ${total} sections have a landscape design`
    return `${picked} of ${total} sections have a landscape design`
  }
  if (data.units_chosen === data.units_total && data.units_total > 0) {
    return `All ${data.units_total} sections laid out · ${data.units_reviewed} reviewed`
  }
  return `${data.units_chosen} of ${data.units_total} sections have a design`
}

/**
 * How full the rail's progress bar is, 0 to 100.
 *
 * Portrait measures pages a person has reviewed. Landscape measures pages
 * with a landscape pick: there is no art director there, so a pick IS the
 * review.
 */
function progressPercent(data: CycleDesign, orientation: Orientation): number {
  if (orientation === "landscape") {
    const { picked, total } = countPicked(data.sections, "landscape")
    return total ? (picked / total) * 100 : 0
  }
  return data.units_total ? (data.units_reviewed / data.units_total) * 100 : 0
}

/** The rail Preview button's tooltip. */
function previewButtonTitle(orientation: Orientation, unitsChosen: number): string {
  if (orientation === "landscape") {
    return "Renders the landscape cover, contents and every page with a landscape template — about a second each"
  }
  if (unitsChosen === 0) return "Choose a template for at least one page first"
  return "Renders every chosen page — about a second each"
}

export function CreateDesignShell({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const { data, isLoading, isFetching, error, refetch } = useCycleDesign(cycleId)
  const setTemplate = useSetTemplate(cycleId)
  const applyLandscape = useApplyLandscapeToAll(cycleId)
  const extract = useExtractSection(cycleId)
  const recheckCustom = useRecheckCustomTemplate(cycleId)

  // "Apply to all": one section's custom design on other sections, fitted by
  // AI on the server. The run is followed from the database (useApplyAll).
  const applyCredits = useAiStep("annual.design.apply_to_all")
  const startApply = useStartApplyAll(cycleId)
  const stopApply = useStopApplyAll(cycleId)
  const undoApply = useUndoApplyAll(cycleId)
  // The popup, and the run whose banner stays up after it ended (the PM closes it).
  const [applyOpen, setApplyOpen] = useState(false)
  const [bannerRun, setBannerRun] = useState<string | null>(null)

  /** Undo a run on every section it changed, or on some; says what happened. */
  const undoApplyRun = (runId: string | undefined, sectionCodes?: string[]) => {
    if (!runId) return
    const titles = Object.fromEntries((data?.sections ?? []).map((s) => [s.section_code, s.title]))
    undoApply.mutate({ runId, sectionCodes }, {
      onSuccess: (res) => {
        const text = undoText(res.restored, res.skipped, titles)
        if (res.restored > 0) toast.success(text)
        else toast(text)
      },
    })
  }

  // Once, when a run this screen saw going ends: keep its banner up and say how it went.
  const announceApplyFinished = (status: ApplyAllStatus) => {
    setBannerRun(status.run_id ?? null)
    const changed = (status.counts?.done ?? 0) + (status.counts?.needs_look ?? 0)
    toast.success(finishedText(status), {
      action: changed > 0
        ? { label: "Undo all", onClick: () => undoApplyRun(status.run_id) }
        : undefined,
    })
  }
  const applyStatus = useApplyAllStatus(cycleId, announceApplyFinished)

  const [selected, setSelected] = useState<RailSelection | null>(null)
  // The contents page is a REPORT-level choice, so it gets its own bit of
  // state rather than a sentinel section code threaded through every lookup
  // below — a fake code would have to be excluded from the rail, the counts,
  // the extract run and the preview, and each of those is a place to forget.
  const [tocOpen, setTocOpen] = useState(false)
  // The cover is a report-level choice too, and it also settles how every
  // section's opening page looks — so it sits above Contents in the rail.
  const [coverOpen, setCoverOpen] = useState(false)
  // The Customize dialog. Report-level like the cover and the contents page,
  // but a dialog rather than a rail entry: it restyles pages that are already
  // laid out instead of being one of the things laid out.
  const [colorsOpen, setColorsOpen] = useState(false)
  // Which of its tabs to open on. The header button goes to Brand; the rail's
  // Cover and Contents entries go straight to Pages, so what somebody clicked
  // for is the thing in front of them.
  const [customizeTab, setCustomizeTab] = useState<CustomizeTab>("brand")
  const [previewKey, setPreviewKey] = useState<string | null>(null)
  // The "create a custom template" panel, in place of the page on the right.
  const [customOpen, setCustomOpen] = useState(false)
  const [jsonOpen, setJsonOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  // Collapsed to a sliver so the preview gets the screen. Driven from the
  // handlers below rather than from an effect on previewMode: an effect would
  // re-collapse the rail on every render while preview is open, so the chevron
  // would appear to do nothing.
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  const [manualRun, setManualRun] = useState<{ force: boolean } | null>(null)
  // Structuring sections runs the AI: not started (automatically or by hand)
  // when the company can't afford it; the reason shows under the toolbar.
  const extractCredits = useAiStep("annual.design.extract")
  const [failures, setFailures] = useState<Record<string, string>>({})
  // Set once the automatic run has had its go. Without it a section that
  // failed would keep `needsRun` true and restart the overlay forever.
  const [autoRunSettled, setAutoRunSettled] = useState(false)

  // The report-level design record, for the contents picker. Separate from
  // useCycleDesign, which is the per-SECTION envelope — these are different
  // records in different tables and conflating them is how the contents choice
  // would end up stored per page.
  const qc = useQueryClient()
  // The same helper the Colours modal reads back, so the two cannot drift
  // apart into a cache miss that silently costs a round trip.
  const designKey = reportDesignKey(cycleId)
  const reportDesign = useQuery({
    queryKey: designKey,
    queryFn: () => annualDesignApi.get(cycleId),
  })
  // Cover templates and colour palettes are reference data — same for every
  // cycle, never invalidated. Fetched once here, in the quiet after the screen
  // has loaded, so opening Colours does not pay for it. Without this the modal
  // came up with an empty pill row and five dashed swatches for as long as the
  // round trip took, which read as broken rather than loading.
  useEffect(() => {
    void qc.prefetchQuery({
      queryKey: DESIGN_CATALOGUE_KEY,
      queryFn: () => annualDesignApi.catalogue(),
      staleTime: Infinity,
    })
  }, [qc])

  const saveCover = useMutation({
    mutationFn: (key: string) =>
      annualDesignApi.save(cycleId, { cover2_template_key: key }),
    onSuccess: (fresh) => qc.setQueryData(designKey, fresh),
  })
  const saveToc = useMutation({
    mutationFn: (key: string) =>
      annualDesignApi.save(cycleId, { toc_template_key: key }),
    onSuccess: (fresh) => qc.setQueryData(designKey, fresh),
  })
  // The landscape cover and contents page: saved in their own fields beside
  // the portrait ones, so each orientation keeps its own.
  const saveLandscapeCover = useMutation({
    mutationFn: (key: string) =>
      annualDesignApi.save(cycleId, { landscape_cover_template_key: key }),
    onSuccess: (fresh) => {
      qc.setQueryData(designKey, fresh)
      // The landscape cover decides which opener every landscape section
      // opens on, and no render cache key names the opener — so every section
      // page already drawn would keep the old one. See revokeCycle.
      revokeCycle(cycleId)
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not save that cover")),
  })
  // The section opener chosen on its own (Split artwork), or "" to have it
  // follow the cover again. Revoked like the landscape cover: every section
  // page is drawn with its opener as sheet 1, and no render cache key names it.
  const saveLandscapeOpener = useMutation({
    mutationFn: (key: string | null) =>
      annualDesignApi.save(cycleId, { landscape_divider_template_key: key ?? "" }),
    onSuccess: (fresh) => {
      qc.setQueryData(designKey, fresh)
      revokeCycle(cycleId)
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not save the section title pages")),
  })
  // The same choice for a portrait report, saved in the portrait field so each
  // orientation keeps its own. Revoked for the same reason: a portrait section
  // page is drawn with its opener as sheet 1 too, and no render cache key
  // names it.
  const savePortraitOpener = useMutation({
    mutationFn: (key: string | null) =>
      annualDesignApi.save(cycleId, { divider_template_key: key ?? "" }),
    onSuccess: (fresh) => {
      qc.setQueryData(designKey, fresh)
      revokeCycle(cycleId)
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not save the section title pages")),
  })
  // ONE section's own title page, or "" to open it on the report's again.
  // Only that section's drawn pages are dropped: the title page is its first
  // sheet, and no other section's pages change.
  const saveSectionOpener = useMutation({
    mutationFn: (pick: { sectionCode: string; key: string | null; orientation: Orientation }) =>
      annualDesignApi.save(cycleId, {
        section_divider: {
          section_code: pick.sectionCode,
          key: pick.key ?? "",
          orientation: pick.orientation,
        },
      }),
    onSuccess: (fresh, pick) => {
      qc.setQueryData(designKey, fresh)
      revokeSection(cycleId, pick.sectionCode)
    },
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not save this section's title page")),
  })
  // No revoke: the contents page is drawn on its own, under its own key, and
  // no section page shows it.
  const saveLandscapeToc = useMutation({
    mutationFn: (key: string) =>
      annualDesignApi.save(cycleId, { landscape_toc_template_key: key }),
    onSuccess: (fresh) => qc.setQueryData(designKey, fresh),
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not save that contents page")),
  })
  // Report-level like the two above. Nothing to revoke afterwards: every
  // render cache key names its template, the two orientations never share a
  // template, and the two landscape sheets — which do — are told apart by
  // keyForFormat. So no set of pictures can be served as another.
  const saveOrientation = useMutation({
    mutationFn: (next: PageFormat) =>
      annualDesignApi.save(cycleId, selectionForPageFormat(next)),
    onSuccess: (fresh) => qc.setQueryData(designKey, fresh),
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not switch the page format")),
  })
  const orientation = orientationOf(reportDesign.data)
  const pageFormat = pageFormatOf(reportDesign.data)
  // The sheet the pages on screen print on. "a4" for portrait too, so every
  // render key outside the presentation sheet stays what it always was.
  const format: LandscapeFormat = pageFormat === "presentation" ? "presentation" : "a4"
  const saveBrand = useMutation({
    // The modal sends `{ brand }` alone. Omitted fields are left alone
    // server-side, so this cannot clobber the cover or contents keys picked in
    // the rail.
    mutationFn: (selection: DesignSelection) => annualDesignApi.save(cycleId, selection),
    onSuccess: (fresh) => {
      qc.setQueryData(designKey, fresh)
      // The colours are not part of any render cache key — a key names the
      // section, the page and the template, and none of those moved — so every
      // drawn page in the map is now the wrong colour and would be served from
      // memory until the tab was reloaded.
      revokeCycle(cycleId)
      // Both preview queries are staleTime: Infinity, so an invalidate would
      // not refetch them; they have to go.
      qc.removeQueries({ queryKey: ["pm", "cycle", cycleId, "cover-preview"] })
      qc.removeQueries({ queryKey: ["pm", "cycle", cycleId, "toc-preview"] })
    },
  })

  const { data: pmData } = usePMCycleDashboard(cycleId)
  const cycleName = (pmData as { cycle?: { cycle_name?: string } } | undefined)?.cycle
    ?.cycle_name

  // Full width, like the report page. Cleans up on unmount.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("sidebar-set-mode", { detail: { mode: "hidden" } }))
    return () => {
      window.dispatchEvent(
        new CustomEvent("sidebar-set-mode", { detail: { mode: "expanded" } }),
      )
    }
  }, [])

  // Anything eligible that has never been structured, or whose content moved
  // since it was, needs a run before the screen is worth looking at.
  const needsRun = useMemo(
    () => (data?.sections ?? []).some((s) => s.eligible && (!s.extracted || s.stale)),
    [data],
  )

  // Derived during render rather than set from an effect: the overlay is a
  // function of "is there unstructured work", so it unmounts on its own once
  // the run has done it.
  const run =
    manualRun ??
    (!isLoading && needsRun && !autoRunSettled && !extractCredits.blocked ? { force: false } : null)

  // Draw every section's page in the background, so clicking one is instant.
  // Mounted here, above the early returns, because hooks cannot sit after a
  // conditional return — and fed `selected` rather than the derived `active`
  // for the same reason. That is no loss: `selected` is the section a person
  // actually clicked, which is exactly what should jump the queue.
  //
  // Held off while the extract overlay is up. Pre-warming underneath it would
  // put render requests in front of the model calls that overlay is waiting
  // on, making the wait people already see longer.
  //
  // And held off while this screen is still reading its own payload. The run
  // ends by refetching, and the pre-warm used to start in the same instant —
  // so the one request whose failure empties the screen was competing with a
  // five-page render batch for the same backend. Whoever is waiting on the
  // screen goes first.
  //
  // And held off until the design record says which way the report prints, or
  // a landscape report would spend its first renders on portrait pages.
  useDesignPrewarm(
    cycleId,
    data?.sections,
    selected?.code ?? null,
    !run && !isFetching && !reportDesign.isPending,
    orientation,
    format,
  )

  if (isLoading && !data) return <PageLoader />

  // React Query keeps serving the last good payload after a failure, which
  // made a session that had lost access look like a working screen with an
  // unexplained red toast. Say so instead.
  //
  // Not for every failure, though. A background refresh that times out — the
  // designer refetches after every extract run, while pages are being drawn —
  // should not throw away a screen that was working and replace it with a
  // full-page error, when the slightly stale payload already in hand is a far
  // better answer. That case gets the amber strip below.
  //
  // WHICH SPLITS THE TWO ON KIND, NOT ON WHETHER THERE IS STALE DATA TO HIDE
  // BEHIND. Keying it off `!data` alone quietly gave 401 and 403 the soft
  // treatment as well, which is precisely the case this check was written to
  // catch: a revoked session got a working-looking designer with an amber
  // strip, and every card click failed. Nothing here retries a lost session
  // either (see providers.tsx), so the strip's "Refresh" could not have fixed
  // it — it is a dead end dressed as a hiccup.
  const lostAccess = isAuthError(error)
  if (error && (!data || lostAccess)) {
    return (
      <div className="flex h-[calc(100vh-8.5rem)] flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="max-w-md text-sm text-red-700">
          {readError(error as MutationError, "This cycle could not be loaded.")}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/pm/cycles/${cycleId}/report`)}
          >
            Back to the report
          </Button>
        </div>
      </div>
    )
  }

  if (!data) return <PageLoader />

  // Derived during render, not in an effect, so the first selection never
  // costs a second pass.
  const eligible = [...data.sections].filter((s) => s.eligible).sort((a, b) => a.order - b.order)
  const fallback: RailSelection | null = eligible.length
    ? { code: eligible[0].section_code, unit: eligible[0].design?.units[0]?.index ?? 1 }
    : null
  const active = selected ?? fallback

  const section = active
    ? data.sections.find((s) => s.section_code === active.code) ?? null
    : null
  const unit = section?.design?.units.find((u) => u.index === active?.unit) ?? null
  const landscape = orientation === "landscape"
  const effectivePreview = templateToShow(unit, previewKey, orientation, format)
  const option = optionFor(unit, effectivePreview, orientation)
  const customPaper = paperFor(orientation, format)
  const customTemplate = customTemplateFor(unit, orientation, format)
  // The latest Apply to all run: its banner, its rail chips, and whether
  // this section is still waiting to be fitted.
  const applyRun = applyStatus.data
  const applyRunning = isRunning(applyRun)
  const showApplyRun = Boolean(applyRun?.run_id) && (applyRunning || applyRun?.run_id === bannerRun)
  const sectionTitles = Object.fromEntries(data.sections.map((s) => [s.section_code, s.title]))
  const applyBadges: Record<string, ApplyBadge> = {}
  if (showApplyRun) {
    for (const [code, state] of Object.entries(applyRun?.sections ?? {})) {
      const text = state.undone ? null : badgeText(state.state)
      if (text) applyBadges[code] = { state: state.state, text }
    }
  }
  const sectionApply = section && applyRunning ? sectionApplyState(applyRun, section.section_code) : null
  const applyBlockedReason = applyRunning
    ? "A design is already being applied in this report. Wait for it to finish, or press Stop."
    : applyCredits.reason

  /** Start Apply to all from the section on screen, on the sheet on screen. */
  const startApplyAll = (sectionCodes: string[]) => {
    if (!section) return
    startApply.mutate(
      { sectionCode: section.section_code, paper: customPaper, sectionCodes },
      {
        onSuccess: (res) => {
          setApplyOpen(false)
          setBannerRun(res.run_id)
          toast.success(`Applying the design to ${res.targets.length} section${res.targets.length === 1 ? "" : "s"}`, {
            description: "You can keep working. Each section shows its new design as soon as it is done.",
          })
        },
      },
    )
  }

  /** Open a section from the banner, the way a click in the rail does. */
  const openSectionFromBanner = (code: string) => {
    const target = data.sections.find((s) => s.section_code === code)
    exitPreview()
    setTocOpen(false)
    setCoverOpen(false)
    setSelected({ code, unit: target?.design?.units[0]?.index ?? 1 })
    setPreviewKey(null)
    setCustomOpen(false)
  }

  // The custom card shows its real first sheet once one has been drawn.
  const customThumb = section && unit && customTemplate
    ? peek(cacheKey(cycleId, section.section_code, unit.index,
      renderTemplateTag(CUSTOM_TEMPLATE_KEY, unit, orientation, format)))?.[0] ?? null
    : null

  // The cover and contents design in use in the orientation on screen. In
  // landscape that is the saved landscape pick, else the default — never the
  // portrait pick, which a landscape report does not print.
  const coverInUse = landscape
    ? landscapeCoverKey(reportDesign.data)
    : reportDesign.data?.cover2_template_key ?? null
  const tocInUse = landscape
    ? landscapeTocKey(reportDesign.data)
    : reportDesign.data?.toc_template_key ?? null
  const coverSaving = landscape ? saveLandscapeCover.isPending : saveCover.isPending
  const tocSaving = landscape ? saveLandscapeToc.isPending : saveToc.isPending
  const chooseCover = (key: string) => {
    if (landscape) saveLandscapeCover.mutate(key)
    else saveCover.mutate(key)
  }
  const chooseToc = (key: string) => {
    if (landscape) saveLandscapeToc.mutate(key)
    else saveToc.mutate(key)
  }
  // The section title pages chosen on their own, in the orientation on screen.
  const openerChoice = landscape
    ? landscapeOpenerChoice(reportDesign.data)
    : portraitOpenerChoice(reportDesign.data)
  const openerSaving = landscape ? saveLandscapeOpener.isPending : savePortraitOpener.isPending
  const chooseOpener = (key: string | null) => {
    if (landscape) saveLandscapeOpener.mutate(key)
    else savePortraitOpener.mutate(key)
  }
  // The report's title page by name when it was chosen on its own, for the
  // per-section picker's "Same as the rest" option. Null means it follows the
  // cover, which the picker says in words.
  const openerNames = landscape ? LANDSCAPE_OPENER_NAMES : PORTRAIT_OPENER_NAMES
  const reportOpenerName = openerChoice ? openerNames[openerChoice] ?? null : null

  // "Use for all sections" applies the landscape card on screen, and says so.
  const keyToApply = landscapeKeyToApply(previewKey, unit)
  const nameToApply = LANDSCAPE_TEMPLATE_SHORT_NAMES[keyToApply] ?? keyToApply

  // What a click on a template card does (see cardClickAction): show it, or,
  // when it is the card on screen, take it off. Taking off the CHOSEN template
  // clears the saved choice, so the section's text shows again; the toast
  // offers Undo, which saves the same template back.
  const clickTemplateCard = (key: string) => {
    if (!section || !unit) return
    const chosenKey = pickedKey(unit, orientation)
    const onScreenKey = customOpen ? null : effectivePreview
    const action = cardClickAction(key, onScreenKey, chosenKey)
    if (action === "preview") {
      setPreviewKey(key)
      return
    }
    setPreviewKey(null)
    if (action === "stop_preview") return

    const pick = { sectionCode: section.section_code, unitIndex: unit.index, orientation }
    const name = key === CUSTOM_TEMPLATE_KEY ? "Custom template" : TEMPLATE_NAMES[key] ?? key
    setTemplate.mutate(
      { ...pick, templateKey: null },
      {
        onSuccess: () => {
          toast(`${name} unselected`, {
            description: "This section shows its text again and prints in the plain layout until you pick a template.",
            action: {
              label: "Undo",
              onClick: () => setTemplate.mutate({ ...pick, templateKey: key }),
            },
          })
        },
      },
    )
  }

  const reExtract = (sectionCode: string) => {
    revokeSection(cycleId, sectionCode)
    extract.mutate({ sectionCode, force: true })
  }

  // Both bits of state move together HERE, in the handler, and deliberately
  // not in an effect watching previewMode. An effect would fire again on every
  // render while preview is open, so reopening the rail would shut it again
  // the instant you let go of the chevron.
  // The preview opens on the cover and the contents page, so having chosen
  // either is reason enough to look — the old guard counted section templates
  // only, and locked out a report whose cover was the thing just picked.
  //
  // Landscape can always preview: its one cover and contents page always
  // exist, so there is always something real to look at.
  const canPreview =
    landscape ||
    data.units_chosen > 0 ||
    Boolean(reportDesign.data?.cover2_template_key) ||
    Boolean(reportDesign.data?.toc_template_key)
  const previewButtonDisabled = !landscape && data.units_chosen === 0

  const enterPreview = () => {
    setPreviewMode(true)
    setRailCollapsed(true)
  }
  const exitPreview = () => {
    setPreviewMode(false)
    setRailCollapsed(false)
  }

  // previewKey is cleared HERE, in the handler, not in an effect watching the
  // orientation: a card looked at in one orientation means nothing in the
  // other, and this repo's lint rejects setState inside effects anyway.
  const switchOrientation = (next: PageFormat) => {
    setPreviewKey(null)
    setCustomOpen(false)
    saveOrientation.mutate(next)
  }

  // The draft download: everything that would still print as a plain page, in
  // the orientation the report prints. Recomputed each render from what is on
  // screen, so it changes the moment a pick lands.
  const downloadGaps = designDownloadGaps(
    data.sections, coverInUse, tocInUse, orientation, failures,
  )
  // A pick still in flight is not in the saved design the export reads yet.
  const designSaving =
    setTemplate.isPending || coverSaving || tocSaving || openerSaving ||
    saveSectionOpener.isPending || saveOrientation.isPending
  // Same moves as the rail's own rows, so a missing item opens exactly as if
  // it had been clicked in the rail.
  const goToGap = (gap: DesignGap) => {
    exitPreview()
    setPreviewKey(null)
    setCustomOpen(false)
    if (gap.target.kind === "cover") {
      setCoverOpen(true)
      setTocOpen(false)
      return
    }
    setCoverOpen(false)
    if (gap.target.kind === "toc") {
      setTocOpen(true)
      return
    }
    setTocOpen(false)
    setSelected({ code: gap.target.code, unit: gap.target.unit })
  }

  const applyLandscapeToAll = () => {
    applyLandscape.mutate(
      { templateKey: keyToApply },
      {
        onSuccess: (res) => {
          const text = landscapeAppliedText(
            res.applied, keyToApply, nameToApply, res.skipped_no_tables,
          )
          if (res.applied === 0) toast(text)
          else toast.success(text)
        },
      },
    )
  }

  return (
    <div className="-m-8 flex h-[calc(100vh-72px)] flex-col">
      {/* Wraps on a narrow window instead of running off the right edge; the
          title keeps a minimum width so it never shrinks to a single letter.
          justify-end keeps a wrapped button on the right, under the others
          (the title's flex-1 still fills the first row). */}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 border-b bg-card px-5 py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label="Go back"
          onClick={() => router.push(`/pm/cycles/${cycleId}/report`)}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-[8rem] flex-1">
          <h1 className="truncate text-sm font-semibold">
            Create Design{cycleName ? ` — ${cycleName}` : ""}
          </h1>
          <p className="text-xs text-muted-foreground">
            {/* "sections", not "pages". A section is designed once and the
                renderer flows it onto however many sheets it needs, so the
                only count that means anything here is sections — calling them
                pages invited a comparison with the sheet counter on the right,
                which counts something else entirely. */}
            {designCountText(data, orientation)}
          </p>
        </div>
        {/* First in the row and labelled in words: this is the one control
            here that changes the whole document, and it was being missed
            among the ghost buttons. */}
        <OrientationToggle
          value={pageFormat}
          onChange={switchOrientation}
          disabled={!reportDesign.data || reportDesign.data.locked || saveOrientation.isPending}
          saving={saveOrientation.isPending}
          locked={reportDesign.data?.locked ?? false}
        />
        <div className="h-5 w-px shrink-0 bg-slate-200" aria-hidden />
        <Button
          variant="ghost"
          size="sm"
          className="h-8"
          onMouseEnter={() => void qc.prefetchQuery({
            queryKey: DESIGN_CATALOGUE_KEY,
            queryFn: () => annualDesignApi.catalogue(),
            staleTime: Infinity,
          })}
          onClick={() => { setCustomizeTab("brand"); setColorsOpen(true) }}
        >
          <Palette className="mr-1.5 h-3.5 w-3.5" />
          Customize
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8"
          onClick={() => setConfirmAll(true)}
          disabled={extract.isPending || extractCredits.blocked}
          title={extractCredits.reason ?? undefined}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Re-extract all
        </Button>
        <div className="h-5 w-px shrink-0 bg-slate-200" aria-hidden />
        {/* The third output of the approved design, beside the PDF and the
            InDesign file in Download. A link, so it can open in a new tab.
            The words show from 1440 px; below that the header is full and
            they would squeeze the title to a letter, so it's the icon alone. */}
        <Button asChild variant="outline" size="sm" className="h-8">
          <Link
            href={`/pm/cycles/${cycleId}/digital-report`}
            aria-label="Digital report"
            title="Digital report: the approved report as an animated website"
          >
            <Globe className="h-3.5 w-3.5 min-[1440px]:mr-1.5" />
            <span className="hidden min-[1440px]:inline">Digital report</span>
          </Link>
        </Button>
        <DesignDownloadButton
          cycleId={cycleId}
          gaps={downloadGaps}
          saving={designSaving}
          locked={reportDesign.data?.locked ?? false}
          onGoTo={goToGap}
        />
      </div>

      <AiCreditsReason step="annual.design.extract" className="px-4" />
      {error && !lostAccess && (
        <div className="flex shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-5 py-2">
          <p className="min-w-0 flex-1 text-[11px] text-amber-900">
            {readError(error as MutationError, "Could not refresh this cycle.")}{" "}
            Showing what was last loaded.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0 text-[11px]"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      )}

      {showApplyRun && applyRun && (
        <ApplyAllBanner
          status={applyRun}
          titles={sectionTitles}
          onStop={() => applyRun.run_id && stopApply.mutate(applyRun.run_id)}
          stopping={stopApply.isPending}
          onUndoAll={() => undoApplyRun(applyRun.run_id)}
          undoing={undoApply.isPending}
          onClose={() => setBannerRun(null)}
          onOpenSection={openSectionFromBanner}
        />
      )}

      <div className="flex min-h-0 flex-1">
        {railCollapsed ? (
          // Wide enough to keep Preview reachable. The button lives in the
          // rail, so a rail collapsed on purpose — not by entering preview —
          // would otherwise take the only way to start one with it.
          <div className="flex h-full w-10 shrink-0 flex-col items-center gap-2 border-r bg-white py-3">
            <button
              type="button"
              onClick={() => setRailCollapsed(false)}
              className="group rounded-md p-1.5 transition-colors hover:bg-slate-100"
              title="Show the section list"
            >
              <PanelLeftOpen className="h-4 w-4 text-slate-400 group-hover:text-slate-600" />
            </button>
            {!previewMode && (
              <button
                type="button"
                onClick={enterPreview}
                disabled={!canPreview}
                className="rounded-md bg-[#492244] p-1.5 text-white transition-colors hover:bg-[#3C1C39] disabled:opacity-40"
                title="Preview the report"
              >
                <Layers className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex w-[360px] shrink-0 flex-col overflow-hidden border-r bg-white">
            <div className="shrink-0 border-b px-5 py-3">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{ width: `${progressPercent(data, orientation)}%` }}
                />
              </div>
            </div>
            {/* Above Cover and outside the scroller, so it is always reachable.
                Deep plum is the palette the REPORTS are drawn in, not the
                product's — this button looks at the document rather than
                editing it, and promoting the colour to a token would imply the
                app had adopted it. */}
            <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2.5">
              <Button
                className="h-9 flex-1 justify-start bg-[#492244] text-white hover:bg-[#3C1C39] focus-visible:ring-[#492244]"
                onClick={previewMode ? exitPreview : enterPreview}
                disabled={previewButtonDisabled}
                title={previewButtonTitle(orientation, data.units_chosen)}
              >
                <Layers className="mr-2 h-4 w-4" />
                {previewMode ? "Back to designing" : "Preview"}
              </Button>
              <button
                type="button"
                onClick={() => setRailCollapsed(true)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                title="Hide the section list"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <CreateDesignRail
                sections={data.sections}
                selected={previewMode || tocOpen || coverOpen ? null : active}
                onSelect={(next) => {
                  exitPreview()
                  setTocOpen(false)
                  setCoverOpen(false)
                  setSelected(next)
                  setPreviewKey(null)
                  setCustomOpen(false)
                }}
                busyCode={extract.isPending ? extract.variables?.sectionCode : null}
                failed={failures}
                onReExtract={reExtract}
                coverActive={coverOpen}
                coverDesign={coverInUse}
                onSelectCover={() => { exitPreview(); setCoverOpen(true); setTocOpen(false) }}
                tocActive={tocOpen}
                tocDesign={tocInUse}
                onSelectToc={() => { exitPreview(); setTocOpen(true); setCoverOpen(false) }}
                orientation={orientation}
                applyBadges={applyBadges}
              />
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
          {previewMode ? (
            // Keyed on the page format so a switch made while previewing
            // starts a fresh run: the panel only starts its run on mount.
            <PreviewAllPanel
              key={pageFormat}
              cycleId={cycleId}
              design={data}
              coverKey={coverInUse}
              tocKey={tocInUse}
              onExit={exitPreview}
              orientation={orientation}
              format={format}
            />
          ) : coverOpen ? (
            // Keyed on the orientation so a design inspected in one
            // orientation is not left on screen in the other.
            <CoverDesignPanel
              key={pageFormat}
              cycleId={cycleId}
              chosen={coverInUse}
              locked={reportDesign.data?.locked ?? false}
              saving={coverSaving}
              onChoose={chooseCover}
              orientation={orientation}
              format={format}
              openerChoice={openerChoice}
              onChooseOpener={chooseOpener}
              savingOpener={openerSaving}
            />
          ) : tocOpen ? (
            <TocDesignPanel
              key={pageFormat}
              cycleId={cycleId}
              chosen={tocInUse}
              locked={reportDesign.data?.locked ?? false}
              saving={tocSaving}
              onChoose={chooseToc}
              orientation={orientation}
              format={format}
            />
          ) : !section || !unit ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-slate-400">
              {eligible.length
                ? "Pick a section on the left."
                : "No section in this report has prose to lay out yet."}
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-start justify-between gap-3 border-b px-5 py-3">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-slate-900">
                    {section.title}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {unit.total > 1 ? `Page ${unit.index} of ${unit.total} · ` : ""}
                    {unit.title}
                  </p>
                  {/* The art director's own sentence, written for whoever is
                      reviewing the page. It replaces the rules classifier's
                      "16 figures, only 412 chars of prose", which explained
                      the rule rather than the judgement. */}
                  {/* Portrait only: the art director never looks at
                      landscape, so its sentence would be about a page that
                      is not the one on screen. */}
                  {/* A plan for a retired template (an old "Data tables"
                      pick) describes a page that no longer exists, so it
                      is hidden and the panel's "Plain layout" stands alone. */}
                  {!landscape && section.plan?.why && !RETIRED_TEMPLATES.has(section.plan.template_key ?? "") && (
                    <p className="mt-1 text-[11px] italic text-indigo-700">
                      {section.plan.why}
                      {unit.template_auto && keyUnlessRetired(unit.template_key) &&
                        " — laid out for you; pick another below to change it."}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8"
                    onClick={() => setJsonOpen(true)}
                  >
                    <Code2 className="mr-1.5 h-3.5 w-3.5" />
                    View JSON
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8"
                    onClick={() => reExtract(section.section_code)}
                    disabled={extract.isPending || extractCredits.blocked}
                    title={extractCredits.reason ?? undefined}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Re-extract
                  </Button>
                </div>
              </div>

              <div className="flex min-h-0 flex-1">
                <div className="w-[420px] shrink-0 overflow-y-auto border-r p-4">
                  <SectionTitlePagePicker
                    options={sectionOpenerOptions(orientation)}
                    choice={sectionOpenerChoice(
                      reportDesign.data, section.section_code, orientation)}
                    reportDefaultName={reportOpenerName}
                    locked={reportDesign.data?.locked ?? false}
                    saving={saveSectionOpener.isPending}
                    onChoose={(key) =>
                      saveSectionOpener.mutate({
                        sectionCode: section.section_code, key, orientation,
                      })}
                  />
                  {landscape && (
                    <div className="mb-3 space-y-2">
                      <p className="text-[11px] leading-relaxed text-slate-500">
                        Pick a landscape template for each section. Sections
                        without one print in a plain two-column landscape layout.
                        &lsquo;Use for all&rsquo; fills only the sections that
                        have no landscape template yet.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 w-full"
                        onClick={applyLandscapeToAll}
                        disabled={applyLandscape.isPending}
                      >
                        {applyLandscape.isPending ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ListChecks className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        {applyToAllLabel(keyToApply, nameToApply)}
                      </Button>
                    </div>
                  )}
                  {!landscape && unit.options.length === 0 && (
                    <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                      <p className="text-[11px] text-amber-900">
                        Couldn&apos;t work out which template suits this page, so
                        none is recommended — every one is still selectable below.
                      </p>
                      {unit.options_error && (
                        <p className="mt-1 font-mono text-[10.5px] text-amber-700">
                          {unit.options_error}
                        </p>
                      )}
                    </div>
                  )}
                  {/* Every template, always: the saved cards first, then
                      any the section was extracted too early to list — and
                      all of them when the recommendation lookup failed. */}
                  <TemplateCardGrid
                    options={cardsFor(unit, orientation, format)}
                    previewKey={customOpen ? null : effectivePreview}
                    chosenKey={pickedKey(unit, orientation)}
                    onPreview={(key) => {
                      setCustomOpen(false)
                      clickTemplateCard(key)
                    }}
                    disabled={setTemplate.isPending}
                    presentation={format === "presentation"}
                    landscape={landscape}
                    customThumb={customThumb}
                    onCreateCustom={SHOW_CUSTOM_TEMPLATES
                      ? () => {
                        if (isBeingFitted(sectionApply)) {
                          toast("Apply to all hasn't finished this section yet", {
                            description: "Wait until it's done, or press Stop, before making a new design here.",
                          })
                          return
                        }
                        setCustomOpen(true)
                      }
                      : undefined}
                    customPanelOpen={customOpen}
                    noPeople={!(unit.blocks?.profiles?.length)}
                  />
                </div>
                <div className="min-h-0 flex-1">
                  {customOpen ? (
                    <CustomTemplatePanel
                      key={`${section.section_code}|${customPaper}`}
                      cycleId={cycleId}
                      sectionCode={section.section_code}
                      sectionTitle={section.title}
                      unit={unit}
                      paper={customPaper}
                      hasExisting={Boolean(customTemplate)}
                      onClose={() => setCustomOpen(false)}
                      onDone={(status) => {
                        // The server saved it and selected it; read it back,
                        // then show it.
                        void refetch().then(() => {
                          setCustomOpen(false)
                          setPreviewKey(CUSTOM_TEMPLATE_KEY)
                          toast.success(customDoneMessage(status))
                        })
                      }}
                    />
                  ) : (
                  <PageRenderPanel
                    cycleId={cycleId}
                    sectionCode={section.section_code}
                    sectionTitle={section.title}
                    unit={unit}
                    templateKey={effectivePreview}
                    option={option}
                    choosing={setTemplate.isPending}
                    orientation={orientation}
                    format={format}
                    onChoose={(key) =>
                      setTemplate.mutate({
                        sectionCode: section.section_code,
                        unitIndex: unit.index,
                        templateKey: key,
                        orientation,
                      })
                    }
                    onRecheck={() =>
                      recheckCustom.mutate({
                        sectionCode: section.section_code,
                        paper: customPaper,
                      })
                    }
                    rechecking={recheckCustom.isPending}
                    onAdjusted={() => refetch()}
                    onApplyToAll={() => setApplyOpen(true)}
                    applyToAllBlockedReason={applyBlockedReason}
                    applyState={sectionApply}
                    onUndoApplied={() =>
                      undoApplyRun(customTemplate?.applied_from?.run_id, [section.section_code])}
                    undoingApplied={undoApply.isPending}
                  />
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <UnitJsonPanel unit={unit} open={jsonOpen} onOpenChange={setJsonOpen} />
      {/* The colours modal — the same one the other report kinds use, narrowed
          to its palette half. It seeds itself from the design record (own
          colours, else the company default), so nothing is passed in here but
          the save. */}
      <DesignDialog
        cycleId={cycleId}
        open={colorsOpen}
        onOpenChange={setColorsOpen}
        defaultTab={customizeTab}
        cover={{ title: cycleName }}
        onApply={async (selection) => {
          await saveBrand.mutateAsync(selection)
        }}
      />
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Re-extract every section?"
        description="Every section's pages will be rebuilt with GPT-4.1 — roughly one model call per page. Template choices for pages that change will be cleared."
        confirmLabel="Re-extract all"
        onConfirm={() => {
          setConfirmAll(false)
          setManualRun({ force: true })
        }}
      />
      {applyOpen && section && customTemplate && (
        <ApplyToAllDialog
          open
          onOpenChange={setApplyOpen}
          sections={data.sections}
          sourceCode={section.section_code}
          sourceTitle={section.title}
          orientation={orientation}
          paper={customPaper}
          starting={startApply.isPending}
          creditsBlocked={applyCredits.blocked}
          onStart={startApplyAll}
        />
      )}

      {run && (
        <CreateDesignExtractRun
          cycleId={cycleId}
          sections={data.sections}
          force={run.force}
          onDone={(f) => {
            setFailures(f)
            setManualRun(null)
            setAutoRunSettled(true)
            void refetch()
          }}
        />
      )}
    </div>
  )
}
