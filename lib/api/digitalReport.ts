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
 * The design studio (2026-12-14) adds the DESIGN to the draft: twelve parts
 * (fonts, colour, cover…), each applied to the whole website, plus the PM's
 * brief (four answers). Tapping an option is a plain rebuild; only "Suggest
 * a design" and a typed request (the assistant) use AI.
 *
 * Speed (2026-12-15, digital-report-studio-speed.md): an "instant" option is
 * switched on the website at once and the build behind it asks for no page.
 *
 * Plans: Centriton/.claude/plans/digital-report-save-download-redesign.md,
 * digital-report-design-studio.md.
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

/** The twenty design parts, each applied to the whole website. */
export type DesignPartKey =
  | "fonts" | "headings" | "titles" | "reading" | "colour" | "palette" | "surface" | "shape" | "depth" | "spacing"
  | "width" | "accent" | "kickers" | "buttons"
  | "home" | "contents" | "layout" | "sections"
  | "cover" | "opener" | "header" | "navigation" | "next" | "dividers" | "footer" | "motion" | "figures" | "tables"
  | "charts"

/** The website's design: one option per part. */
export type SiteDesign = Record<DesignPartKey, string>

/** One part of the AI designer's layer (2026-12-16): its CSS, @keyframes, JavaScript and structure. */
export interface AiDesignPiece {
  css?: string
  global_css?: string
  js?: string
  html?: string
}

/**
 * The AI designer's layer on top of the website: a shared look and one piece
 * per part. The engine checks every piece before drawing it.
 * Plan: Centriton/.claude/plans/digital-report-ai-designer.md
 */
export interface AiDesign {
  look: string
  parts: Record<string, AiDesignPiece>
  summary?: string
  /** The creative direction it was made from ("continue" designs the rest in it). */
  brief?: string
  /** Parts not finished yet: "continue" / Finish the rest designs only these. */
  pending?: string[]
}

/** One option of a part, as the studio shows it. */
export interface DesignOption {
  key: string
  name: string
  /** One line saying what it looks like. */
  line: string
  /**
   * The studio may switch it on the website it already shows, at once (only
   * a style switch changes). Missing = it needs the website built again.
   */
  instant?: boolean
}

/** One part of the design, with its options (the default first). */
export interface DesignPart {
  key: DesignPartKey
  name: string
  about: string
  /** The piece of the page this part draws, when the PM can select it there. */
  piece?: "cover" | "opener" | "navigation"
  options: DesignOption[]
}

/** One of the four questions of the first visit. */
export interface BriefQuestion {
  key: "feel" | "readers" | "stand_out" | "colour"
  question: string
  answers: DesignOption[]
}

/** The PM's answers to the four questions (any may be missing). */
export type DesignBrief = Partial<Record<BriefQuestion["key"], string>>

/** A curated style direction: every part set at once (a starting point). */
export interface DesignDirection {
  key: string
  name: string
  line: string
  design: SiteDesign
}

/** What the studio can offer, read from the server (the one source of truth). */
export interface DesignCatalogue {
  parts: DesignPart[]
  directions: DesignDirection[]
  brief_questions: BriefQuestion[]
  defaults: SiteDesign
  /** The website templates (2026-12-17): picked once, then customised with their own parts. */
  templates: WebsiteTemplate[]
}

/** A website template: the PM picks one the first time they open the studio. */
export type TemplateKey = "showcase" | "minimal"

export interface WebsiteTemplate {
  key: TemplateKey
  name: string
  line: string
  /** The option parts this template offers (the options panel shows only these). */
  parts: DesignPartKey[]
}

/** A choice this website can't draw yet, and what it shows instead. */
export interface DesignRepair {
  part: DesignPartKey
  chosen: string
  shown: string
  reason: string
}

/** One change the assistant made. */
export type AssistantChange =
  | { kind: "design"; part: DesignPartKey; option: string }
  | { kind: "block"; block: string; action: "look"; look: string }
  | { kind: "block"; block: string; action: "move"; direction: "up" | "down" }

/** The assistant's answer to one typed request. */
export interface AssistantAnswer {
  reply: string
  changes: AssistantChange[]
  /** Up to four parts worth a look next. */
  suggestions: DesignPartKey[]
  /** Why it couldn't do it ("" when it could). */
  cannot: string
}

/** A built preview: the whole website as one HTML document, plus what the PM needs around it. */
export interface DigitalReportPreview {
  /** The website. Empty only in an answer asked for without the page (PreviewOptions.withPage false). */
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
  /** Only after Suggest a design: false when the AI failed and the standard design came back. */
  arranged_by_ai?: boolean
  /** The design it was built from (the new draft design). Null when the server sent none. */
  design: SiteDesign | null
  /** The AI designer's layer it was built from (null: none). */
  ai_design?: AiDesign | null
  /** Choices this website can't draw yet (the preview shows the fallback). */
  repairs: DesignRepair[]
  /** Only after a typed request: the assistant's answer. */
  assistant?: AssistantAnswer
}

/** The screen's saved state on load. */
export interface DigitalReportState {
  saved: SavedInfo | null
  /** The saved layout: where the PM's draft starts. */
  layout: DigitalReportLayout | null
  /** The saved design (every part), the PM's brief, and the parts on offer. */
  design?: SiteDesign | null
  brief?: DesignBrief
  catalogue?: DesignCatalogue | null
  /** The saved AI design (null: none). */
  ai_design?: AiDesign | null
  /** The website template; null = never opened, so the studio shows "Select a template" first. */
  template?: TemplateKey | null
}

/** A layout edit: a block's look, a move, or back to the standard arrangement. */
export type LayoutEdit =
  | { action: "variant"; scene: string; variant: string }
  | { action: "move"; scene: string; direction: "up" | "down" }
  | { action: "reset"; to: "rules" }

/**
 * The PM's unsaved work, sent with every call. Leaving `sitemap` out means
 * "the saved pages"; leaving `design` or `brief` out means "the saved one".
 */
export interface DigitalReportDraft {
  layout: DigitalReportLayout | null
  sitemap?: WebSitemap | null
  design?: SiteDesign | null
  brief?: DesignBrief
  /** The AI designer's layer (null: none; left out: the saved one). */
  ai_design?: AiDesign | null
}

/**
 * Three minutes. A build normally takes up to a minute (the server reads the
 * whole report and the page engine lays out every page), so the default 30 s
 * would cut off a build that is working fine.
 */
export const DIGITAL_REPORT_TIMEOUT_MS = 180000
/** Arrange with AI adds the AI's answer (up to three minutes) to a build. */
export const ARRANGE_TIMEOUT_MS = 360000
/** A typed request: the assistant (up to 45 s) and a build. */
export const ASSISTANT_TIMEOUT_MS = 240000

/** The digital report routes of one cycle. */
function baseUrl(cycleId: string): string {
  return `/pm/cycles/${encodeURIComponent(cycleId)}/digital-report`
}

/** The draft as the server reads it: layout always (null is meaningful), the rest when there is one. */
function draftBody(draft: DigitalReportDraft): Record<string, unknown> {
  const body: Record<string, unknown> = { layout: draft.layout }
  if (draft.sitemap) body.sitemap = draft.sitemap
  if (draft.design) body.design = draft.design
  if (draft.brief) body.brief = draft.brief
  if (draft.ai_design !== undefined) body.ai_design = draft.ai_design
  return body
}

/** How recent the server's read of the report must be: see PreviewOptions.reportRead. */
export type ReportRead = "opening" | "fresh"

/** Options for a preview build. */
export interface PreviewOptions {
  /** Mark every block so the PM can pick it (edit mode). */
  edit?: boolean
  /** Open the preview on this block (after an edit). */
  focusScene?: string | null
  /**
   * false: answer everything but the page (the studio already switched an
   * instant design option on the website it shows). Default true.
   */
  withPage?: boolean
  /**
   * "opening": the studio just opened (a read of the report at most 20 s
   * old). "fresh": Rebuild, read the report now. Left out: an option tap or
   * an edit, which may reuse the server's read of the last few minutes.
   */
  reportRead?: ReportRead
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
  const body: Record<string, unknown> = {
    edit: options.edit === true,
    focus_scene: options.focusScene ?? null,
    ...(draft ? draftBody(draft) : {}),
  }
  if (options.withPage === false) body.html = false
  if (options.reportRead) body.report_read = options.reportRead
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/preview`, body, {
    timeout: DIGITAL_REPORT_TIMEOUT_MS,
  })
  return data
}

/** "Suggest a design": the AI picks the design parts and every block's look (guided by the draft's brief); returns the preview of it as the new draft (raw). */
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

/**
 * One typed request (up to 200 characters) to the design assistant, about
 * the draft and the selected piece (`target`: "scene:<id>", "part:cover"…).
 * Returns the preview of the new draft (raw), with the assistant's answer.
 */
export async function askDesignAssistant(
  cycleId: string,
  draft: DigitalReportDraft,
  message: string,
  target: string | null,
): Promise<unknown> {
  const body = { message, target, edit: true, ...draftBody(draft) }
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/assistant`, body, { timeout: ASSISTANT_TIMEOUT_MS })
  return data
}

/**
 * Pick the website's template ("Select a template", or Switch template).
 * Stored at once on the server. Plan: Centriton/.claude/plans/digital-report-templates.md
 */
export async function chooseDigitalReportTemplate(cycleId: string, template: TemplateKey): Promise<unknown> {
  const { data } = await apiClient.put(`${baseUrl(cycleId)}/template`, { template })
  return data
}

/** A short preview of one template made of this report's content (raw {template, html}). Nothing is stored. */
export async function getDigitalReportTemplateSample(cycleId: string, template: TemplateKey): Promise<unknown> {
  const { data } = await apiClient.post(`${baseUrl(cycleId)}/template-sample`, { template }, {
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

