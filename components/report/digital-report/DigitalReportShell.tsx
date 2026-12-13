"use client"

/**
 * The Digital report screen: the approved report as an animated website.
 *
 * Opened from Create Design's header. Three tabs:
 * - Pages: the sitemap (which sections become which pages, in which menu
 *   group). The same editor the old "Web" screen had.
 * - Preview: build the website from the approved report and look at it, on
 *   desktop or phone size; "Arrange with AI" (the AI picks each block's
 *   look) and "Edit blocks" (the PM changes a look or moves a block).
 * - Publish: put it live on Centriyon, publish changes, roll back, take it
 *   offline, show it on Google.
 *
 * All tabs stay mounted while hidden, so switching tabs keeps the editor's
 * zoom and selection and doesn't reload the website. The sitemap draft lives
 * here (useSitemapDraft) so Back and the Preview tab know about unsaved
 * changes.
 *
 * Plan: Centriton/.claude/plans/digital-report-microsite.md (slices 1-3).
 */

import { ArrowLeft, Globe, LayoutList, MonitorPlay } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { SitemapWorkspace } from "@/components/report/web/SitemapWorkspace"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  useDigitalReportPreview, useDigitalReportPublishing, useDigitalReportState,
} from "@/hooks/useDigitalReport"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useSitemapDraft } from "@/hooks/useWebSitemap"
import type { LayoutEdit } from "@/lib/api/digitalReport"
import { centriyonBaseUrl } from "@/lib/centriyon"
import { actionErrorText, previewErrorText } from "@/lib/digitalReport"

import { DigitalReportPreview, type PreviewWork } from "./DigitalReportPreview"
import { DigitalReportPublish } from "./DigitalReportPublish"

type DigitalReportTab = "pages" | "preview" | "publish"

/** True for the three tab names, so a stray value from the tabs can't break the screen. */
function isDigitalReportTab(value: string): value is DigitalReportTab {
  return value === "pages" || value === "preview" || value === "publish"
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
  const { built, build, arrange, editLayout } = useDigitalReportPreview(cycleId)
  const stateQuery = useDigitalReportState(cycleId)
  const publishing = useDigitalReportPublishing(cycleId)
  const [tab, setTab] = useState<DigitalReportTab>("pages")
  const [editMode, setEditMode] = useState(false)
  const [selectedScene, setSelectedScene] = useState<string | null>(null)

  // The saved sitemap as text: stored with each build, so the Preview tab can
  // say when the pages were saved again after the preview was made.
  const sitemapSnapshot = JSON.stringify(sitemap.saved)
  const previewOutdated = built !== null && built.sitemapSnapshot !== sitemapSnapshot

  const work: PreviewWork = build.isPending ? "build" : arrange.isPending ? "arrange" : editLayout.isPending ? "edit" : null
  const previewError = previewErrorFor(build.error, arrange.error, editLayout.error)

  /** Forget the last failure of the other preview actions before starting one. */
  function clearPreviewErrors() {
    build.reset()
    arrange.reset()
    editLayout.reset()
  }

  /** Build (or rebuild) the preview, in the current mode. */
  function buildPreview(nextEditMode: boolean = editMode, focusScene: string | null = null) {
    clearPreviewErrors()
    build.mutate({ sitemapSnapshot, edit: nextEditMode, focusScene })
  }

  /** Edit mode on or off: the website is rebuilt with or without its block marks. */
  function toggleEdit() {
    const next = !editMode
    setEditMode(next)
    if (!next) setSelectedScene(null)
    buildPreview(next, next ? selectedScene : null)
  }

  /** Arrange with AI (one AI job). */
  function arrangeWithAi() {
    clearPreviewErrors()
    arrange.mutate({ sitemapSnapshot, edit: editMode })
  }

  /** Save a layout edit; the answer is the preview, opened on that block. */
  function saveLayoutEdit(edit: LayoutEdit) {
    clearPreviewErrors()
    if (edit.action === "reset") setSelectedScene(null)
    editLayout.mutate({ sitemapSnapshot, edit })
  }

  const publishRunning = publishing.publish.isPending
    ? "publish"
    : publishing.makeLive.isPending
      ? "live"
      : publishing.unpublish.isPending
        ? "unpublish"
        : publishing.setVisibility.isPending
          ? "visibility"
          : null
  const publishError = publishErrorFor(publishing)

  /** Back to Create Design, asking first when the Pages tab has unsaved edits. */
  function goBack() {
    if (sitemap.dirty && !window.confirm("You have unsaved changes. Leave without saving?")) return
    router.push(`/pm/cycles/${cycleId}/create-design`)
  }

  /** Switch tabs (ignores anything that isn't one of the two tabs). */
  function changeTab(value: string) {
    if (isDigitalReportTab(value)) setTab(value)
  }

  return (
    <Tabs
      value={tab}
      onValueChange={changeTab}
      className="-m-8 flex h-[calc(100vh-72px)] flex-col"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-5 py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label="Back to Create Design"
          title="Back to Create Design"
          onClick={goBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-[10rem] flex-1">
          <h1 className="truncate text-sm font-semibold">
            Digital report{cycleName ? ` — ${cycleName}` : ""}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            The approved report as an animated website. Arrange its pages, then preview it.
          </p>
        </div>
        <TabsList className="shrink-0">
          <TabsTrigger value="pages" className="gap-1.5">
            <LayoutList className="h-3.5 w-3.5" />
            Pages
            {sitemap.dirty && (
              <>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                <span className="sr-only">(unsaved changes)</span>
              </>
            )}
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1.5">
            <MonitorPlay className="h-3.5 w-3.5" />
            Preview
          </TabsTrigger>
          <TabsTrigger value="publish" className="gap-1.5">
            <Globe className="h-3.5 w-3.5" />
            Publish
            {stateQuery.data?.publish && !stateQuery.data.publish.unpublished_at && (
              <>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span className="sr-only">(live)</span>
              </>
            )}
          </TabsTrigger>
        </TabsList>
      </div>

      {/* forceMount + hidden when inactive: see the note at the top. */}
      <TabsContent
        value="pages"
        forceMount
        className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden"
      >
        <SitemapWorkspace sitemap={sitemap} />
      </TabsContent>
      <TabsContent
        value="preview"
        forceMount
        className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden"
      >
        <DigitalReportPreview
          preview={built?.preview ?? null}
          building={work !== null}
          work={work}
          editMode={editMode}
          onToggleEdit={toggleEdit}
          onArrange={arrangeWithAi}
          selectedScene={selectedScene}
          onSelectScene={setSelectedScene}
          onEditLayout={saveLayoutEdit}
          hasAiLayout={stateQuery.data?.has_ai_layout === true}
          errorText={previewError}
          pagesUnsaved={sitemap.dirty}
          previewOutdated={previewOutdated}
          onBuild={() => buildPreview()}
          onOpenPages={() => setTab("pages")}
        />
      </TabsContent>
      <TabsContent
        value="publish"
        forceMount
        className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden"
      >
        <DigitalReportPublish
          state={stateQuery.isLoading ? undefined : stateQuery.data?.publish ?? null}
          centriyonBase={centriyonBaseUrl()}
          busy={publishRunning !== null}
          running={publishRunning}
          errorText={publishError ?? (stateQuery.isError ? actionErrorText(stateQuery.error, "Couldn't load the publishing state.") : null)}
          onPublish={() => publishing.publish.mutate()}
          onMakeLive={(version) => publishing.makeLive.mutate(version)}
          onUnpublish={() => publishing.unpublish.mutate()}
          onSetVisibility={(isPublic) => publishing.setVisibility.mutate(isPublic)}
        />
      </TabsContent>
    </Tabs>
  )
}

/** The words for the latest failed preview action (build, arrange or edit), or null. */
function previewErrorFor(buildError: unknown, arrangeError: unknown, editError: unknown): string | null {
  if (buildError) return previewErrorText(buildError)
  if (arrangeError) return previewErrorText(arrangeError)
  if (editError) return actionErrorText(editError, "Couldn't change the block. Try again.")
  return null
}

/** The words for a failed publishing action, or null. */
function publishErrorFor(publishing: ReturnType<typeof useDigitalReportPublishing>): string | null {
  if (publishing.publish.error) return actionErrorText(publishing.publish.error, "Couldn't publish. Try again.")
  if (publishing.makeLive.error) return actionErrorText(publishing.makeLive.error, "Couldn't change the live version. Try again.")
  if (publishing.unpublish.error) return actionErrorText(publishing.unpublish.error, "Couldn't take it offline. Try again.")
  if (publishing.setVisibility.error) return actionErrorText(publishing.setVisibility.error, "Couldn't change the Google setting. Try again.")
  return null
}
