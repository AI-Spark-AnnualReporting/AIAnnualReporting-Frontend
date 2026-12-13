/**
 * The Digital report screen's API.
 *
 * - Preview (slice 1): the server gathers the approved report, its Create
 *   Design blocks, the saved sitemap and the brand, and the page engine turns
 *   them into ONE self-contained HTML document.
 * - Layout (slice 2): "Arrange with AI" (one AI job) and the PM's edits to the
 *   look of each block. Both answer with a fresh preview.
 * - Publishing (slice 3): a version goes live at a Centriyon link; older
 *   versions are kept for rollback.
 *
 * Plan: Centriton/.claude/plans/digital-report-microsite.md.
 */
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
  /** Every look this kind of block can have, the default first. */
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

/** Who arranged the saved layout, and when. */
export interface LayoutSummary {
  made_by: "ai" | "rules" | "pm" | string
  made_at: string | null
}

/** A built preview: the whole website as one HTML document, plus notes for the PM. */
export interface DigitalReportPreview {
  html: string
  /** Plain sentences about anything the preview could not do perfectly. */
  notes: string[]
  counts: DigitalReportCounts
  /** Every block, by id (the ids the website sends in edit mode). */
  scenes: Record<string, SceneInfo>
  /** The saved layout it used, or null for the standard layout. */
  layout: LayoutSummary | null
  /** Only after Arrange with AI: false when the AI failed and the rules were used. */
  arranged_by_ai?: boolean
}

/** One published version. */
export interface PublishedVersion {
  n: number
  published_at: string
  by?: string
  files?: number
  bytes?: number
}

/** The website's publishing state. */
export interface PublishState {
  slug: string
  /** The public address, when the server knows it; else the screen builds it. */
  url: string | null
  live_version: number
  /** Shown on Google ("Show on Google" switch). */
  public: boolean
  published_at?: string
  published_by?: string
  /** Set while the site is offline. */
  unpublished_at: string | null
  /** Kept versions, newest first. */
  versions: PublishedVersion[]
}

/** The screen's saved state on load. */
export interface DigitalReportState {
  layout: LayoutSummary | null
  has_ai_layout: boolean
  publish: PublishState | null
}

/** A layout edit: a block's look, a move, or a reset. */
export type LayoutEdit =
  | { action: "variant"; scene: string; variant: string }
  | { action: "move"; scene: string; direction: "up" | "down" }
  | { action: "reset"; to: "ai" | "rules" }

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

/** Options for a preview build. */
export interface PreviewOptions {
  /** Mark every block so the PM can pick it (edit mode). */
  edit?: boolean
  /** Open the preview on this block (after an edit). */
  focusScene?: string | null
}

/** The saved layout summary and publishing state. */
export async function getDigitalReportState(cycleId: string): Promise<DigitalReportState> {
  const { data } = await apiClient.get(baseUrl(cycleId))
  return data
}

/**
 * Ask the server to build the preview.
 *
 * @returns the server's raw answer; read it with previewFromResponse
 */
export async function buildDigitalReportPreview(
  cycleId: string,
  options: PreviewOptions = {},
): Promise<unknown> {
  const body = { edit: options.edit === true, focus_scene: options.focusScene ?? null }
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/preview`, body, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** "Arrange with AI": the AI picks every block's look; returns the new preview (raw). */
export async function arrangeDigitalReport(cycleId: string, edit: boolean): Promise<unknown> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/arrange`, { edit }, {
    timeout: ARRANGE_TIMEOUT_MS,
  })
  return data
}

/** Save a layout edit; returns the new preview (raw, in edit mode). */
export async function editDigitalReportLayout(cycleId: string, edit: LayoutEdit): Promise<unknown> {
  const { data } = await apiClient.put(`${baseUrl(cycleId)}/layout`, edit, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** Publish a new version (it goes live at once). */
export async function publishDigitalReport(cycleId: string): Promise<PublishState> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/publish`, {}, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** Make a kept version the live one (rollback). */
export async function makeDigitalReportVersionLive(cycleId: string, version: number): Promise<PublishState> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/versions/${version}/live`, {})
  return data
}

/** Take the website offline. */
export async function unpublishDigitalReport(cycleId: string): Promise<PublishState> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/unpublish`, {})
  return data
}

/** Show the website on Google, or hide it. */
export async function setDigitalReportVisibility(cycleId: string, isPublic: boolean): Promise<PublishState> {
  const { data } = await apiClient.put(`${baseUrl(cycleId)}/visibility`, { public: isPublic })
  return data
}
