/**
 * The Digital report screen's data: the saved state, the preview, and the
 * publishing actions.
 *
 * The preview itself is not saved anywhere, so it lives in this hook's state.
 * A build, an "Arrange with AI" and a layout edit all answer with a fresh
 * preview; a failed one leaves the last good preview on screen (with the error
 * above it) rather than blanking the page.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import {
  arrangeDigitalReport, buildDigitalReportPreview, editDigitalReportLayout, getDigitalReportState,
  makeDigitalReportVersionLive, publishDigitalReport, setDigitalReportVisibility, unpublishDigitalReport,
  type DigitalReportPreview, type DigitalReportState, type LayoutEdit, type PublishState,
} from "@/lib/api/digitalReport"
import { EmptyPreviewError, previewFromResponse } from "@/lib/digitalReport"

/** A built preview, and the saved pages (sitemap) it was built from. */
export interface BuiltPreview {
  preview: DigitalReportPreview
  /** The saved sitemap at build time, as JSON, to tell when the pages changed since. */
  sitemapSnapshot: string
  /** Built in edit mode (every block can be picked). */
  edit: boolean
}

/** The react-query key of one cycle's digital report state. */
export function digitalReportStateKey(cycleId: string) {
  return ["pm", "cycle", cycleId, "digital-report"] as const
}

/** Read a preview answer, refusing one with no page in it. */
function readPreview(raw: unknown): DigitalReportPreview {
  const preview = previewFromResponse(raw)
  if (!preview) throw new EmptyPreviewError()
  return preview
}

/** The saved layout summary and the publishing state of a cycle. */
export function useDigitalReportState(cycleId: string) {
  return useQuery<DigitalReportState>({
    queryKey: digitalReportStateKey(cycleId),
    queryFn: () => getDigitalReportState(cycleId),
    enabled: Boolean(cycleId),
    staleTime: 30_000,
  })
}

/** What a build is asked for. */
export interface BuildRequest {
  sitemapSnapshot: string
  edit: boolean
  focusScene?: string | null
}

/** What an Arrange with AI is asked for. */
export interface ArrangeRequest {
  sitemapSnapshot: string
  edit: boolean
}

/** What a layout edit is asked for. */
export interface EditRequest {
  sitemapSnapshot: string
  edit: LayoutEdit
}

/**
 * The preview of one cycle's digital report, and the three ways to make one.
 *
 * @param cycleId the reporting cycle
 * @returns `built` (the last good preview, or null) and the build, arrange
 *          and edit mutations
 */
export function useDigitalReportPreview(cycleId: string) {
  const queryClient = useQueryClient()
  const [built, setBuilt] = useState<BuiltPreview | null>(null)

  /** Keep a new preview, and refresh the saved state (the layout may have changed). */
  function keep(preview: DigitalReportPreview, sitemapSnapshot: string, edit: boolean) {
    setBuilt({ preview, sitemapSnapshot, edit })
    void queryClient.invalidateQueries({ queryKey: digitalReportStateKey(cycleId) })
  }

  const build = useMutation({
    // The snapshot is only carried along to be stored with the result: the
    // server reads the saved sitemap itself.
    mutationFn: async (request: BuildRequest) => {
      const raw = await buildDigitalReportPreview(cycleId, { edit: request.edit, focusScene: request.focusScene })
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, request.edit),
  })

  const arrange = useMutation({
    mutationFn: async (request: ArrangeRequest) => {
      const raw = await arrangeDigitalReport(cycleId, request.edit)
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, request.edit),
  })

  const editLayout = useMutation({
    mutationFn: async (request: EditRequest) => {
      const raw = await editDigitalReportLayout(cycleId, request.edit)
      return { preview: readPreview(raw), request }
    },
    // An edit always answers in edit mode.
    onSuccess: ({ preview, request }) => keep(preview, request.sitemapSnapshot, true),
  })

  return { built, build, arrange, editLayout }
}

/**
 * Publish, roll back, take offline, and show on Google. Each answers with the
 * new publishing state, which is put straight into the saved-state cache.
 *
 * @param cycleId the reporting cycle
 */
export function useDigitalReportPublishing(cycleId: string) {
  const queryClient = useQueryClient()

  /** Put a new publishing state into the cached screen state. */
  function store(publish: PublishState) {
    queryClient.setQueryData<DigitalReportState | undefined>(digitalReportStateKey(cycleId), (current) =>
      current ? { ...current, publish } : { layout: null, has_ai_layout: false, publish },
    )
  }

  const publish = useMutation({ mutationFn: () => publishDigitalReport(cycleId), onSuccess: store })
  const makeLive = useMutation({
    mutationFn: (version: number) => makeDigitalReportVersionLive(cycleId, version),
    onSuccess: store,
  })
  const unpublish = useMutation({ mutationFn: () => unpublishDigitalReport(cycleId), onSuccess: store })
  const setVisibility = useMutation({
    mutationFn: (isPublic: boolean) => setDigitalReportVisibility(cycleId, isPublic),
    onSuccess: store,
  })
  return { publish, makeLive, unpublish, setVisibility }
}
