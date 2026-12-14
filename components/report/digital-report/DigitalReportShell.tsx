"use client"

/**
 * The Digital report screen: the approved report as an animated website.
 *
 * Opened from Create Design's header. One slim header, then two tabs:
 * - Pages: the sitemap (which sections become which pages, in which menu group).
 * - Website: the website itself, with its tools floating over it ("Arrange
 *   with AI", "Edit blocks" and the rest).
 *
 * Saving (the PM's call, 2026-12-14): there is ONE saved copy and no history.
 * The pages and the block layout are a draft in the browser until Save, which
 * overwrites the saved copy. The very first build is saved straight away.
 * Save and Download are never both on: Download gives the saved website as
 * one HTML file, so it waits until there is nothing left to save.
 *
 * Design: the Apple design skill (one quiet header, status next to the
 * actions it explains, a single filled button at a time, instant press
 * feedback, critically damped motion; see digitalReport.module.css).
 *
 * Both tabs stay mounted while hidden, so switching keeps the editor's zoom
 * and selection and doesn't reload the website.
 *
 * Plan: Centriton/.claude/plans/digital-report-save-download-redesign.md.
 */

import { ArrowLeft, Check, Download, Loader2, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { SitemapWorkspace } from "@/components/report/web/SitemapWorkspace"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { HintTooltip } from "@/components/ui/hint-tooltip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDigitalReport } from "@/hooks/useDigitalReport"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useSitemapDraft } from "@/hooks/useWebSitemap"
import type { DigitalReportDraft, LayoutEdit } from "@/lib/api/digitalReport"
import {
  actionErrorText, downloadBlockedReason, previewErrorText, sameLayout, saveStateOf, saveStatusText,
  type SaveState,
} from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

import { DigitalReportPreview, type PreviewWork } from "./DigitalReportPreview"
import styles from "./digitalReport.module.css"

type DigitalReportTab = "pages" | "website"

/** A question the screen is asking before doing something that can't be undone. */
type PendingConfirm = "undo" | "arrange" | "standard" | "leave" | null

/** True for the two tab names, so a stray value from the tabs can't break the screen. */
function isDigitalReportTab(value: string): value is DigitalReportTab {
  return value === "pages" || value === "website"
}

/**
 * The whole Digital report screen of one cycle.
 *
 * @param cycleId the reporting cycle
 */
export function DigitalReportShell({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  // Same source as Create Design's title, so the two headers name the cycle alike.
  const { data: pmData } = usePMCycleDashboard(cycleId)
  const cycleName =
    (pmData as { cycle?: { cycle_name?: string } } | undefined)?.cycle?.cycle_name ?? ""

  const sitemap = useSitemapDraft(cycleId)
  const report = useDigitalReport(cycleId)
  const { built, build, arrange, editLayout, save, download, draftLayout, stateQuery } = report
  const saved = stateQuery.data?.saved ?? null
  const savedLayout = stateQuery.data?.layout ?? null

  const [tab, setTab] = useState<DigitalReportTab>("website")
  const [editMode, setEditMode] = useState(false)
  const [selectedScene, setSelectedScene] = useState<string | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null)

  // The pages draft as text: kept with each build, so the screen knows when
  // the pages changed after the website on screen was built.
  const sitemapSnapshot = JSON.stringify(sitemap.draft)
  const pagesOutdated = built !== null && built.sitemapSnapshot !== sitemapSnapshot

  const saveState: SaveState = saveStateOf({
    saved,
    previewFingerprint: built?.preview.fingerprint ?? null,
    pagesChanged: sitemap.dirty || pagesOutdated,
    layoutChanged: !sameLayout(draftLayout, savedLayout),
  })
  const work: PreviewWork = build.isPending ? "build" : arrange.isPending ? "arrange" : editLayout.isPending ? "edit" : null
  const busy = work !== null || save.isPending
  const previewError = previewErrorFor(build.error, arrange.error, editLayout.error)
  const headerError = save.error
    ? actionErrorText(save.error, "Couldn't save. Try again.")
    : download.error
      ? actionErrorText(download.error, "Couldn't download the website. Try again.")
      : null

  /** The draft as the server wants it. */
  function currentDraft(): DigitalReportDraft {
    return { layout: draftLayout, sitemap: sitemap.draft }
  }

  /** Forget the last failure of every action before starting one. */
  function clearErrors() {
    build.reset()
    arrange.reset()
    editLayout.reset()
    save.reset()
    download.reset()
  }

  /** Build (or rebuild) the website from a draft, in the current mode. */
  function buildWebsite(draft: DigitalReportDraft = currentDraft(), nextEditMode: boolean = editMode,
                        focusScene: string | null = null) {
    clearErrors()
    build.mutate({ draft, sitemapSnapshot: JSON.stringify(draft.sitemap ?? null), edit: nextEditMode, focusScene })
  }

  // Open on the saved website: build it once the saved copy and the pages
  // have loaded. Before the first save the empty state asks instead.
  const openedSaved = useRef(false)
  useEffect(() => {
    if (openedSaved.current || !report.draftReady || sitemap.query.isLoading) return
    if (!saved || built !== null || build.isPending) return
    openedSaved.current = true
    buildWebsite()
    // buildWebsite is a plain function of this render; the guard above makes it run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.draftReady, sitemap.query.isLoading, saved, built, build.isPending])

  // Leaving or reloading the tab with unsaved work asks first.
  const hasUnsavedWork = saveState === "unsaved"
  useEffect(() => {
    if (!hasUnsavedWork) return
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [hasUnsavedWork])

  /** Edit mode on or off: the website is rebuilt with or without its block marks. */
  function toggleEdit() {
    const next = !editMode
    setEditMode(next)
    if (!next) setSelectedScene(null)
    buildWebsite(currentDraft(), next, next ? selectedScene : null)
  }

  /** Arrange with AI, asking first when it would replace the PM's own unsaved arrangement. */
  function requestArrange() {
    if (draftLayout?.made_by === "pm" && saveState === "unsaved") {
      setPendingConfirm("arrange")
      return
    }
    arrangeWithAi()
  }

  /** Arrange with AI (one AI job): the answer is the new draft, not saved. */
  function arrangeWithAi() {
    clearErrors()
    arrange.mutate({ draft: currentDraft(), sitemapSnapshot, edit: editMode })
  }

  /** One edit of the draft; the answer is the preview, opened on that block. */
  function applyLayoutEdit(edit: LayoutEdit) {
    clearErrors()
    if (edit.action === "reset") setSelectedScene(null)
    editLayout.mutate({ draft: currentDraft(), sitemapSnapshot, edit })
  }

  /** Save the draft (pages and layout) as THE saved copy. */
  function saveDraft() {
    clearErrors()
    const draft = currentDraft()
    save.mutate(draft, {
      onSuccess: (state) => {
        toast.success("Digital report saved")
        // The pages changed since the website on screen was built: show what was saved.
        if (!built || built.preview.fingerprint !== state.saved?.fingerprint) {
          buildWebsite({ layout: state.layout, sitemap: draft.sitemap }, editMode)
        }
      },
    })
  }

  /** Throw the draft away: back to the saved pages and layout. */
  function undoChanges() {
    setPendingConfirm(null)
    setSelectedScene(null)
    report.setDraftLayout(savedLayout)
    sitemap.setDraft(sitemap.saved)
    buildWebsite({ layout: savedLayout, sitemap: sitemap.saved }, editMode)
  }

  /** Download the saved website as one HTML file. */
  function downloadWebsite() {
    clearErrors()
    download.mutate()
  }

  /** Back to Create Design, asking first when there is unsaved work. */
  function goBack() {
    if (hasUnsavedWork) {
      setPendingConfirm("leave")
      return
    }
    router.push(`/pm/cycles/${cycleId}/create-design`)
  }

  /** Switch tabs (ignores anything that isn't one of the two tabs). */
  function changeTab(value: string) {
    if (isDigitalReportTab(value)) setTab(value)
  }

  const downloadReason = downloadBlockedReason(saveState, built !== null)
  const canSave = (saveState === "unsaved" || saveState === "changed") && !busy && report.draftReady

  return (
    <Tabs
      value={tab}
      onValueChange={changeTab}
      className={cn(styles.screen, "-m-8 flex h-[calc(100vh-72px)] flex-col bg-slate-50")}
    >
      {/* One row at every desktop width: the title shortens rather than the
          header growing a second line when the save state changes. */}
      <header className="flex shrink-0 items-center gap-x-4 border-b border-slate-200/80 bg-white px-4 py-2.5">
        <button
          type="button"
          aria-label="Back to Create Design"
          title="Back to Create Design"
          onClick={goBack}
          className={cn(
            styles.press,
            "grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
        >
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.01em] text-slate-900">
            Digital report
          </h1>
          {cycleName && (
            <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
              {cycleName}
            </p>
          )}
        </div>

        <SegmentedTabs tab={tab} pagesUnsaved={sitemap.dirty} />

        <div className="flex shrink-0 items-center justify-end gap-2">
          <SaveStatus state={saveState} text={saveStatusText(saveState, saved)} saving={save.isPending} />
          {/* Only for the PM's own changes: when the report itself changed, going
              back to the saved layout would still show the new content. */}
          {saveState === "unsaved" && saved && (
            <button
              type="button"
              onClick={() => setPendingConfirm("undo")}
              disabled={busy}
              className={cn(
                styles.press,
                "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-slate-600",
                "hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
              )}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Undo changes
            </button>
          )}
          <HeaderButton
            filled={canSave}
            disabled={!canSave}
            onClick={saveDraft}
            hint={canSave ? "" : save.isPending ? "Saving…" : "Everything is saved."}
          >
            {save.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : saveState === "saved" ? (
              <Check className="h-4 w-4" />
            ) : null}
            {saveState === "saved" ? "Saved" : "Save"}
          </HeaderButton>
          <HeaderButton
            filled={downloadReason === null}
            disabled={downloadReason !== null || download.isPending || busy}
            onClick={downloadWebsite}
            hint={downloadReason ?? (download.isPending ? "Making the file…" : "The saved website as one HTML file.")}
          >
            {download.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download
          </HeaderButton>
        </div>
      </header>

      {headerError && (
        <p role="alert" className="shrink-0 border-b border-red-200 bg-red-50 px-5 py-2 text-[13px] text-red-800">
          {headerError}
        </p>
      )}

      {/* forceMount + hidden when inactive: see the note at the top. */}
      <TabsContent value="pages" forceMount className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
        <SitemapWorkspace sitemap={sitemap} />
      </TabsContent>
      <TabsContent value="website" forceMount className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
        <DigitalReportPreview
          preview={built?.preview ?? null}
          building={work !== null}
          work={work}
          editMode={editMode}
          onToggleEdit={toggleEdit}
          onArrange={requestArrange}
          selectedScene={selectedScene}
          onSelectScene={setSelectedScene}
          onEditLayout={applyLayoutEdit}
          onResetToStandard={() => setPendingConfirm("standard")}
          errorText={previewError}
          pagesOutdated={pagesOutdated}
          firstBuild={!saved}
          onBuild={() => buildWebsite()}
          onOpenPages={() => setTab("pages")}
        />
      </TabsContent>

      <ConfirmDialog
        open={pendingConfirm === "undo"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Undo your changes?"
        description="The pages and the blocks go back to how they were when you last saved. Your unsaved changes are lost."
        confirmLabel="Undo changes"
        onConfirm={undoChanges}
      />
      <ConfirmDialog
        open={pendingConfirm === "arrange"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Arrange with AI?"
        description="The AI picks a new look for every block. This replaces the changes you made to the blocks since you last saved, and uses AI credits."
        confirmLabel="Arrange with AI"
        variant="default"
        onConfirm={() => {
          setPendingConfirm(null)
          arrangeWithAi()
        }}
      />
      <ConfirmDialog
        open={pendingConfirm === "standard"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Go back to the standard arrangement?"
        description="Every block gets its standard look and place. You can still Undo changes until you save."
        confirmLabel="Use the standard arrangement"
        variant="default"
        onConfirm={() => {
          setPendingConfirm(null)
          applyLayoutEdit({ action: "reset", to: "rules" })
        }}
      />
      <ConfirmDialog
        open={pendingConfirm === "leave"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Leave without saving?"
        description="You have unsaved changes to the digital report. They are lost if you leave now."
        confirmLabel="Leave without saving"
        onConfirm={() => {
          setPendingConfirm(null)
          router.push(`/pm/cycles/${cycleId}/create-design`)
        }}
      />
    </Tabs>
  )
}

/**
 * Pages | Website, as one segmented control: a white thumb slides under the
 * chosen tab. Radix tabs underneath, so the arrow keys and screen readers
 * work as tabs.
 */
function SegmentedTabs({ tab, pagesUnsaved }: { tab: DigitalReportTab; pagesUnsaved: boolean }) {
  const trigger = cn(
    styles.press,
    "relative z-10 inline-flex h-8 min-w-[6.5rem] items-center justify-center gap-1.5 rounded-full px-4",
    "text-[13px] font-semibold tracking-[0.005em] text-slate-500 shadow-none",
    "data-[state=active]:bg-transparent data-[state=active]:text-slate-900 data-[state=active]:shadow-none",
    "hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
  )
  return (
    <TabsList className={cn(styles.segmented, "h-auto shrink-0 bg-transparent p-[3px]")}>
      <span aria-hidden data-tab={tab} className={styles.segmentThumb} />
      <TabsTrigger value="pages" className={trigger}>
        Pages
        {pagesUnsaved && (
          <>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            <span className="sr-only">(unsaved changes)</span>
          </>
        )}
      </TabsTrigger>
      <TabsTrigger value="website" className={trigger}>
        Website
      </TabsTrigger>
    </TabsList>
  )
}

/** The pill that says whether the work is saved, placed right before Save and Download. */
function SaveStatus({ state, text, saving }: { state: SaveState; text: string; saving: boolean }) {
  const dotColour =
    state === "saved" ? "bg-emerald-500" : state === "none" ? "bg-slate-300" : "bg-amber-500"
  return (
    <p
      role="status"
      aria-live="polite"
      // A steady width, so Save and Download don't shift sideways as the words change.
      className="inline-flex min-w-[10.5rem] max-w-[16rem] items-center justify-end gap-2 rounded-full px-2.5 py-1 text-[12.5px] font-medium tracking-[0.005em] text-slate-600"
    >
      <span aria-hidden className={cn(styles.dot, "h-2 w-2 shrink-0 rounded-full", dotColour, saving && "scale-75")} />
      <span className="truncate">{saving ? "Saving…" : text}</span>
    </p>
  )
}

/**
 * Save or Download. Only one of the two is ever filled (the action that
 * makes sense now); the other is a quiet outline, and says why it waits.
 */
function HeaderButton({
  filled,
  disabled,
  onClick,
  hint,
  children,
}: {
  filled: boolean
  disabled: boolean
  onClick: () => void
  hint: string
  children: React.ReactNode
}) {
  return (
    <HintTooltip text={hint}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          styles.press,
          "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold tracking-[0.005em]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1",
          filled
            ? "bg-brand text-brand-foreground shadow-[0_1px_2px_rgb(15_23_42/0.2)] hover:bg-brand/90"
            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
          "disabled:cursor-not-allowed",
          !filled && "disabled:text-slate-400",
        )}
      >
        {children}
      </button>
    </HintTooltip>
  )
}

/** The words for the latest failed preview action (build, arrange or edit), or null. */
function previewErrorFor(buildError: unknown, arrangeError: unknown, editError: unknown): string | null {
  if (buildError) return previewErrorText(buildError)
  if (arrangeError) return previewErrorText(arrangeError)
  if (editError) return actionErrorText(editError, "Couldn't change the block. Try again.")
  return null
}
