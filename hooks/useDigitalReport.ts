/**
 * The Digital report screen's data: the saved copy, the PM's draft layout,
 * the preview, and Save / Download.
 *
 * The draft lives here (in the browser) until Save; every build, "Arrange
 * with AI" and block edit sends it and gets the new draft back with the new
 * preview. The saved copy's info sits in the react-query cache, so Save, the
 * first build (which the server saves straight away) and a reload all agree.
 * A failed call leaves the last good preview on screen (with the error above
 * it) rather than blanking the page.
 *
 * Plan: Centriton/.claude/plans/digital-report-save-download-redesign.md.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import {
  arrangeDigitalReport, buildDigitalReportPreview, downloadDigitalReport, editDigitalReportLayout,
  getDigitalReportState, saveDigitalReport,
  type DigitalReportDraft, type DigitalReportLayout, type DigitalReportPreview, type DigitalReportState,
  type LayoutEdit,
} from "@/lib/api/digitalReport"
import { saveFile } from "@/lib/api/reportReview"
import type { WebSitemapResponse } from "@/lib/api/webSitemap"
import { QUERY_KEYS } from "@/lib/constants"
import { EmptyPreviewError, previewFromResponse } from "@/lib/digitalReport"

/** A built preview, and the pages (sitemap) it was built from. */
export interface BuiltPreview {
  preview: DigitalReportPreview
  /** The pages draft at build time, as JSON, to tell when the pages changed since. */
  sitemapSnapshot: string
  /** Built in edit mode (every block can be picked). */
  edit: boolean
}

/** The react-query key of one cycle's saved copy. */
export function digitalReportStateKey(cycleId: string) {
  return ["pm", "cycle", cycleId, "digital-report"] as const
}

/** Read a preview answer, refusing one with no page in it. */
function readPreview(raw: unknown): DigitalReportPreview {
  const preview = previewFromResponse(raw)
  if (!preview) throw new EmptyPreviewError()
  return preview
}

/** What a build is asked for. */
export interface BuildRequest {
  draft: DigitalReportDraft
  sitemapSnapshot: string
  edit: boolean
  focusScene?: string | null
}

/** What an Arrange with AI is asked for. */
export interface ArrangeRequest {
  draft: DigitalReportDraft
  sitemapSnapshot: string
  edit: boolean
}

/** What a layout edit is asked for. */
export interface EditRequest {
  draft: DigitalReportDraft
  sitemapSnapshot: string
  edit: LayoutEdit
}

/**
 * Everything the Digital report screen does with the server.
 *
 * @param cycleId the reporting cycle
 * @returns the saved copy (query), the draft layout and its setter, the last
 *          good preview, and the build / arrange / edit / save / download calls
 */
export function useDigitalReport(cycleId: string) {
  const queryClient = useQueryClient()
  const stateKey = digitalReportStateKey(cycleId)
  const stateQuery = useQuery<DigitalReportState>({
    queryKey: stateKey,
    queryFn: () => getDigitalReportState(cycleId),
    enabled: Boolean(cycleId),
    staleTime: 30_000,
  })

  // The draft starts as the saved layout, once it has loaded. Set during
  // render rather than in an effect, so there is never a frame with no draft
  // (React's "adjusting state when a prop changes" pattern).
  const [draftLayout, setDraftLayout] = useState<DigitalReportLayout | null>(null)
  const [draftReady, setDraftReady] = useState(false)
  if (!draftReady && stateQuery.data) {
    setDraftReady(true)
    setDraftLayout(stateQuery.data.layout)
  }

  const [built, setBuilt] = useState<BuiltPreview | null>(null)

  /** Keep a new preview and its layout as the draft; learn about a save the server made. */
  function keep(preview: DigitalReportPreview, sitemapSnapshot: string, edit: boolean) {
    setBuilt({ preview, sitemapSnapshot, edit })
    setDraftLayout(preview.layout)
    const cached = queryClient.getQueryData<DigitalReportState>(stateKey)
    if (preview.saved && !cached?.saved) {
      // The cycle's first build: the server saved it straight away.
      queryClient.setQueryData<DigitalReportState>(stateKey, { saved: preview.saved, layout: preview.layout })
    } else if (preview.saved && cached?.saved && cached.saved.fingerprint !== preview.saved.fingerprint) {
      // Saved meanwhile, in another tab: read the saved copy again.
      void queryClient.invalidateQueries({ queryKey: stateKey })
    }
  }

  const build = useMutation({
    mutationFn: async (request: BuildRequest) => {
      const raw = await buildDigitalReportPreview(cycleId, request.draft, {
        edit: request.edit,
        focusScene: request.focusScene,
      })
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, request.edit),
  })

  const arrange = useMutation({
    mutationFn: async (request: ArrangeRequest) => {
      const raw = await arrangeDigitalReport(cycleId, request.draft, request.edit)
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, request.edit),
  })

  const editLayout = useMutation({
    mutationFn: async (request: EditRequest) => {
      const raw = await editDigitalReportLayout(cycleId, request.draft, request.edit)
      return { preview: readPreview(raw), request }
    },
    // An edit always answers in edit mode.
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, true),
  })

  const save = useMutation({
    mutationFn: (draft: DigitalReportDraft) => saveDigitalReport(cycleId, draft),
    onSuccess: (state, draft) => {
      queryClient.setQueryData<DigitalReportState>(stateKey, state)
      // The server's tidy copy of the layout becomes the draft, so the two match exactly.
      setDraftLayout(state.layout)
      // The pages were saved too: the Pages tab's "saved" is now the draft.
      if (draft.sitemap) {
        queryClient.setQueryData<WebSitemapResponse>(QUERY_KEYS.PM_CYCLE_WEB_SITEMAP(cycleId), (old) =>
          old ? { ...old, sitemap: draft.sitemap ?? old.sitemap } : old,
        )
      }
    },
  })

  const download = useMutation({
    mutationFn: () => downloadDigitalReport(cycleId),
    onSuccess: ({ blob, fileName }) => saveFile(blob, fileName),
  })

  return { stateQuery, draftLayout, setDraftLayout, draftReady, built, build, arrange, editLayout, save, download }
}
