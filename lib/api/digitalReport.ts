/**
 * The Digital report screen's API.
 *
 * The PM works on a DRAFT that lives in the browser: the pages (sitemap) and
 * the layout (each block's look and order). Building the preview, "Arrange
 * with AI" and block edits send the draft and answer with a fresh preview and
 * the new draft; they save nothing. Save overwrites the ONE saved copy (no
 * history). Download gives the saved website as one HTML file, and only works
 * while nothing has changed since Save. A cycle's very first build is saved
 * straight away.
 *
 * Plan: Centriton/.claude/plans/digital-report-save-download-redesign.md.
 */
import { downloadFileName } from "@/lib/digitalReport"

import type { WebSitemap } from "./webSitemap"
import { apiClient } from "./client"

/** How much the preview holds, as counted by the server. */
export interface DigitalReportCounts {
  pages: number
  scenes: number
  figures: number
  tables: number
  sections: number
  /** Sections shown as plain text, because Create Design has no blocks for them. */
  text_only_sections: number
}

/** The kinds of block on the website. */
export type SceneType = "prose" | "figures" | "statement" | "table" | "people"

/** One block of the website, as the look picker needs it (edit mode). */
export interface SceneInfo {
  type: SceneType
  /** Its current look, one of `variants`. */
  variant: string
  /** Every look this block can have, the default first. */
  variants: string[]
  /** A short description: "6 figures: Revenue…", "Quote: We did not…". */
  label: string
  /** The report section it comes from, and the website page it is on. */
  section: string
  page: string
  can_move_up: boolean
  can_move_down: boolean
  /** A section shown from its text: its blocks keep the report's order. */
  fixed_order: boolean
}

/**
 * The layout: each section's blocks, looks and order. The browser keeps it
 * as an opaque recipe and sends it back; the server checks it every time.
 */
export interface DigitalReportLayout {
  made_by: "ai" | "rules" | "pm" | string
  made_at: string | null
  sections: Record<string, unknown>
  home_figures: string[]
  [key: string]: unknown
}

/** The saved copy: a fingerprint of what it shows, and who saved it when. */
export interface SavedInfo {
  fingerprint: string
  saved_at: string | null
  saved_by: string | null
}

/** A built preview: the whole website as one HTML document, plus what the PM needs around it. */
export interface DigitalReportPreview {
  html: string
  /** Plain sentences about anything the preview could not do perfectly. */
  notes: string[]
  counts: DigitalReportCounts
  /** Every block, by id (the ids the website sends in edit mode). */
  scenes: Record<string, SceneInfo>
  /** The layout it was built from: the new draft. Null = the standard arrangement. */
  layout: DigitalReportLayout | null
  /** A fingerprint of what this preview shows (compared with the saved one). */
  fingerprint: string
  /** The saved copy, or null before the first save. */
  saved: SavedInfo | null
  /** Only after Arrange with AI: false when the AI failed and the standard arrangement came back. */
  arranged_by_ai?: boolean
}

/** The screen's saved state on load. */
export interface DigitalReportState {
  saved: SavedInfo | null
  /** The saved layout: where the PM's draft starts. */
  layout: DigitalReportLayout | null
}

/** A layout edit: a block's look, a move, or back to the standard arrangement. */
export type LayoutEdit =
  | { action: "variant"; scene: string; variant: string }
  | { action: "move"; scene: string; direction: "up" | "down" }
  | { action: "reset"; to: "rules" }

/** The PM's unsaved work, sent with every call. Leaving `sitemap` out means "the saved pages". */
export interface DigitalReportDraft {
  layout: DigitalReportLayout | null
  sitemap?: WebSitemap | null
}

/**
 * Three minutes. A build normally takes up to a minute (the server reads the
 * whole report and the page engine lays out every page), so the default 30 s
 * would cut off a build that is working fine.
 */
export const DIGITAL_REPORT_TIMEOUT_MS = 180000
/** Arrange with AI adds the AI's answer (up to three minutes) to a build. */
export const ARRANGE_TIMEOUT_MS = 360000

/** The digital report routes of one cycle. */
function baseUrl(cycleId: string): string {
  return `/pm/cycles/${encodeURIComponent(cycleId)}/digital-report`
}

/** The draft as the server reads it: layout always (null is meaningful), sitemap when there is one. */
function draftBody(draft: DigitalReportDraft): Record<string, unknown> {
  const body: Record<string, unknown> = { layout: draft.layout }
  if (draft.sitemap) body.sitemap = draft.sitemap
  return body
}

/** Options for a preview build. */
export interface PreviewOptions {
  /** Mark every block so the PM can pick it (edit mode). */
  edit?: boolean
  /** Open the preview on this block (after an edit). */
  focusScene?: string | null
}

/** The saved copy (info and layout). */
export async function getDigitalReportState(cycleId: string): Promise<DigitalReportState> {
  const { data } = await apiClient.get(baseUrl(cycleId))
  return data
}

/**
 * Build the preview of the draft (null: the saved copy). A cycle's first
 * build is also saved.
 *
 * @returns the server's raw answer; read it with previewFromResponse
 */
export async function buildDigitalReportPreview(
  cycleId: string,
  draft: DigitalReportDraft | null,
  options: PreviewOptions = {},
): Promise<unknown> {
  const body = {
    edit: options.edit === true,
    focus_scene: options.focusScene ?? null,
    ...(draft ? draftBody(draft) : {}),
  }
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/preview`, body, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** "Arrange with AI": the AI picks every block's look; returns the preview of it as the new draft (raw). */
export async function arrangeDigitalReport(cycleId: string, draft: DigitalReportDraft, edit: boolean): Promise<unknown> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/arrange`, { edit, ...draftBody(draft) }, {
    timeout: ARRANGE_TIMEOUT_MS,
  })
  return data
}

/** One edit of the draft; returns the new preview (raw, in edit mode) with the new draft. */
export async function editDigitalReportLayout(
  cycleId: string,
  draft: DigitalReportDraft,
  edit: LayoutEdit,
): Promise<unknown> {
  const { data } = await apiClient.put(`${baseUrl(cycleId)}/layout`, { ...edit, ...draftBody(draft) }, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** Save the draft as THE saved copy (overwrites the last one). */
export async function saveDigitalReport(cycleId: string, draft: DigitalReportDraft): Promise<DigitalReportState> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/save`, draftBody(draft))
  return data
}

/** The saved website as one HTML file, with the server's file name. */
export async function downloadDigitalReport(cycleId: string): Promise<{ blob: Blob; fileName: string }> {
  try {
    const response = await apiClient.get(`${baseUrl(cycleId)}/download`, {
      responseType: "blob",
      timeout: DIGITAL_REPORT_TIMEOUT_MS,
    })
    const disposition = String(response.headers?.["content-disposition"] ?? "")
    return { blob: response.data as Blob, fileName: downloadFileName(disposition) }
  } catch (error) {
    throw await withReadableDetails(error)
  }
}

/**
 * A failed download's body arrives as a Blob (the request asked for one), so
 * the server's sentence ("The report changed since you saved…") is read out
 * of it here, where every other screen expects it.
 */
async function withReadableDetails(error: unknown): Promise<unknown> {
  const failed = error as { details?: unknown } | null
  if (!failed || !(failed.details instanceof Blob)) return error
  try {
    return { ...failed, details: JSON.parse(await failed.details.text()) }
  } catch {
    return { ...failed, details: null }
  }
}

