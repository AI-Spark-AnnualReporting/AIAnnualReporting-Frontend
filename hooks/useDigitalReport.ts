/**
 * The digital report design studio's data: the saved copy, the PM's draft
 * (layout, design and brief), the preview, and Save / Download.
 *
 * The draft lives here (in the browser) until Save; every build, "Suggest a
 * design", block edit and typed request sends it and gets the new draft back
 * with the new preview. The saved copy's info sits in the react-query cache,
 * so Save, the first build (which the server saves straight away) and a
 * reload all agree. A failed call leaves the last good preview on screen
 * (with the error beside it) rather than blanking the page.
 *
 * Several builds can be on their way at once (the PM taps three options in a
 * row). Only the answer to the LATEST request is kept: an older answer that
 * arrives late would otherwise put back an older design.
 *
 * Speed (2026-12-15): a build of an "instant" option asks for no page (the
 * studio already switched it on the website). Its answer updates everything
 * else (fingerprint, notes, repairs) and keeps the website and its frame.
 *
 * Plans: Centriton/.claude/plans/digital-report-save-download-redesign.md,
 * digital-report-design-studio.md.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"

import {
  arrangeDigitalReport, askDesignAssistant, buildDigitalReportPreview, chooseDigitalReportTemplate,
  downloadDigitalReport, editDigitalReportLayout, getDigitalReportState, saveDigitalReport,
  type DesignBrief, type DigitalReportDraft, type DigitalReportLayout, type DigitalReportPreview,
  type AiDesign, type DigitalReportState, type LayoutEdit, type ReportRead, type SiteDesign, type TemplateKey,
} from "@/lib/api/digitalReport"
import { saveFile } from "@/lib/api/reportReview"
import { cleanAiDesign } from "@/lib/digitalReportDesigner"
import type { WebSitemapResponse } from "@/lib/api/webSitemap"
import { QUERY_KEYS } from "@/lib/constants"
import {
  EmptyPreviewError, cleanBrief, cleanCatalogue, cleanDesign, cleanLayout, cleanSaved, cleanTemplate,
  previewFromResponse,
} from "@/lib/digitalReport"

/** A built preview, and the pages (sitemap) it was built from. */
export interface BuiltPreview {
  preview: DigitalReportPreview
  /** The pages draft at build time, as JSON, to tell when the pages changed since. */
  sitemapSnapshot: string
  /**
   * Which request drew the page (newer requests have bigger numbers): a new
   * number means a new website to load. An answer without a page keeps it.
   */
  sequence: number
}

/** The react-query key of one cycle's saved copy. */
export function digitalReportStateKey(cycleId: string) {
  return ["pm", "cycle", cycleId, "digital-report"] as const
}

/** Read a preview answer, refusing one with no page in it (unless no page was asked for). */
function readPreview(raw: unknown, withoutPage = false): DigitalReportPreview {
  const preview = previewFromResponse(raw, withoutPage)
  if (!preview) throw new EmptyPreviewError()
  return preview
}

/** The saved state as the studio uses it (every part checked). */
function readState(raw: unknown): DigitalReportState {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    saved: cleanSaved(body.saved),
    layout: cleanLayout(body.layout),
    design: cleanDesign(body.design),
    brief: cleanBrief(body.brief),
    catalogue: cleanCatalogue(body.catalogue),
    ai_design: cleanAiDesign(body.ai_design),
    // null: never opened, the studio shows "Select a template" first (2026-12-17).
    template: cleanTemplate(body.template),
  }
}

/** What a build is asked for. */
export interface BuildRequest {
  draft: DigitalReportDraft
  focusScene?: string | null
  /** false: the website on screen already shows the draft (instant options); answer without a page. */
  withPage?: boolean
  /** How recent the server's read of the report must be (see PreviewOptions.reportRead). */
  reportRead?: ReportRead
}

/** What a typed request is asked for. */
export interface AssistantRequest {
  draft: DigitalReportDraft
  message: string
  target: string | null
}

/** What a layout edit is asked for. */
export interface EditRequest {
  draft: DigitalReportDraft
  edit: LayoutEdit
}

/** A request with its place in line. */
type Numbered<T> = T & { sequence: number }

/**
 * Everything the design studio does with the server.
 *
 * @param cycleId the reporting cycle
 * @returns the saved copy (query), the draft and its setters, the last good
 *          preview, and the build / suggest / edit / assistant / save /
 *          download calls
 */
export function useDigitalReport(cycleId: string) {
  const queryClient = useQueryClient()
  const stateKey = digitalReportStateKey(cycleId)
  const stateQuery = useQuery<DigitalReportState>({
    queryKey: stateKey,
    queryFn: async () => readState(await getDigitalReportState(cycleId)),
    enabled: Boolean(cycleId),
    staleTime: 30_000,
  })

  // The draft starts as the saved copy, once it has loaded. Set during
  // render rather than in an effect, so there is never a frame with no draft
  // (React's "adjusting state when a prop changes" pattern).
  const [draftLayout, setDraftLayout] = useState<DigitalReportLayout | null>(null)
  const [draftDesign, setDraftDesign] = useState<SiteDesign | null>(null)
  const [draftBrief, setDraftBrief] = useState<DesignBrief>({})
  // The AI designer's layer (2026-12-16): null = none.
  const [draftAiDesign, setDraftAiDesign] = useState<AiDesign | null>(null)
  const [draftReady, setDraftReady] = useState(false)
  if (!draftReady && stateQuery.data) {
    setDraftReady(true)
    setDraftLayout(stateQuery.data.layout)
    setDraftDesign(stateQuery.data.design ?? stateQuery.data.catalogue?.defaults ?? null)
    setDraftBrief(stateQuery.data.brief ?? {})
    setDraftAiDesign(stateQuery.data.ai_design ?? null)
  }

  const [built, setBuilt] = useState<BuiltPreview | null>(null)
  // The number of the latest request; answers to older ones are dropped.
  const latest = useRef(0)

  /** The next request's number. */
  function nextSequence(): number {
    latest.current += 1
    return latest.current
  }

  /**
   * Keep a new preview and its draft (layout and design), unless a newer
   * request was sent meanwhile; learn about a save the server made.
   *
   * @param withoutPage the answer has no page: the website on screen (its
   *        page and its frame) stays, everything else is the new answer's
   * @returns true when the preview was kept
   */
  function keep(preview: DigitalReportPreview, sitemapSnapshot: string, sequence: number,
                withoutPage = false): boolean {
    if (sequence !== latest.current) return false
    if (withoutPage) {
      setBuilt((previous) => (previous
        ? { preview: { ...preview, html: previous.preview.html }, sitemapSnapshot, sequence: previous.sequence }
        : previous))
    } else {
      setBuilt({ preview, sitemapSnapshot, sequence })
    }
    setDraftLayout(preview.layout)
    if (preview.design) setDraftDesign(preview.design)
    setDraftAiDesign(preview.ai_design ?? null)
    const cached = queryClient.getQueryData<DigitalReportState>(stateKey)
    if (preview.saved && !cached?.saved) {
      // The cycle's first build: the server saved it straight away.
      queryClient.setQueryData<DigitalReportState>(stateKey, {
        ...(cached ?? { saved: null, layout: null }),
        saved: preview.saved,
        layout: preview.layout,
        design: preview.design,
        ai_design: preview.ai_design ?? null,
      })
    } else if (preview.saved && cached?.saved && cached.saved.fingerprint !== preview.saved.fingerprint) {
      // Saved meanwhile, in another tab: read the saved copy again.
      void queryClient.invalidateQueries({ queryKey: stateKey })
    }
    return true
  }

  /** The pages draft of a request, as JSON. */
  function snapshotOf(draft: DigitalReportDraft): string {
    return JSON.stringify(draft.sitemap ?? null)
  }

  const build = useMutation({
    mutationFn: async (request: Numbered<BuildRequest>) => {
      const withoutPage = request.withPage === false
      const raw = await buildDigitalReportPreview(cycleId, request.draft, {
        edit: true, focusScene: request.focusScene, withPage: !withoutPage, reportRead: request.reportRead,
      })
      return { preview: readPreview(raw, withoutPage), request }
    },
    onSuccess: ({ preview, request }) =>
      keep(preview, snapshotOf(request.draft), request.sequence, request.withPage === false),
  })

  const suggest = useMutation({
    mutationFn: async (request: Numbered<{ draft: DigitalReportDraft }>) => {
      const raw = await arrangeDigitalReport(cycleId, request.draft, true)
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, snapshotOf(request.draft), request.sequence),
  })

  const editLayout = useMutation({
    mutationFn: async (request: Numbered<EditRequest>) => {
      const raw = await editDigitalReportLayout(cycleId, request.draft, request.edit)
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, snapshotOf(request.draft), request.sequence),
  })

  const assistant = useMutation({
    mutationFn: async (request: Numbered<AssistantRequest>) => {
      const raw = await askDesignAssistant(cycleId, request.draft, request.message, request.target)
      return { preview: readPreview(raw), request }
    },
    onSuccess: ({ preview, request }) => keep(preview, snapshotOf(request.draft), request.sequence),
  })

  // The website template (2026-12-17): stored on the server the moment it is picked
  // (the first visit's "Select a template", or Switch template).
  const chooseTemplate = useMutation({
    mutationFn: async (template: TemplateKey) => {
      const answer = (await chooseDigitalReportTemplate(cycleId, template)) as { template?: unknown } | null
      return cleanTemplate(answer?.template) ?? template
    },
    onSuccess: (template) => {
      const cached = queryClient.getQueryData<DigitalReportState>(stateKey)
      if (cached) queryClient.setQueryData<DigitalReportState>(stateKey, { ...cached, template })
    },
  })

  const save = useMutation({
    mutationFn: async (draft: DigitalReportDraft) => readState(await saveDigitalReport(cycleId, draft)),
    onSuccess: (state, draft) => {
      const cached = queryClient.getQueryData<DigitalReportState>(stateKey)
      // Saving never changes the template (it is stored when picked).
      queryClient.setQueryData<DigitalReportState>(stateKey, {
        ...state, catalogue: cached?.catalogue ?? null, template: cached?.template ?? state.template ?? null,
      })
      // The server's tidy copy becomes the draft, so the two match exactly.
      setDraftLayout(state.layout)
      if (state.design) setDraftDesign(state.design)
      setDraftAiDesign(state.ai_design ?? null)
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

  return {
    stateQuery, draftReady,
    draftLayout, setDraftLayout, draftDesign, setDraftDesign, draftBrief, setDraftBrief, draftAiDesign, setDraftAiDesign,
    built, nextSequence, build, suggest, editLayout, assistant, save, download, chooseTemplate,
  }
}
