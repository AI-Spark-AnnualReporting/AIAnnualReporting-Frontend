/**
 * The Digital report screen's small rules: reading the server's answer, what a
 * failed build says, whether the PM's work is saved, and the line that sums up
 * a preview.
 *
 * Pure functions, so they run under plain node (see digitalReport.test.ts).
 */

import { cleanAiDesign } from "./digitalReportDesigner.ts"
import type {
  AssistantAnswer, AssistantChange, BriefQuestion, DesignBrief, DesignCatalogue, DesignDirection, DesignOption, DesignPart,
  DesignPartKey, DesignRepair, DigitalReportCounts, DigitalReportLayout, DigitalReportPreview, SavedInfo,
  SceneInfo, SceneType, SiteDesign, TemplateKey, WebsiteTemplate,
} from "./api/digitalReport.ts"

export const APPROVAL_NEEDED_TEXT = "The digital report opens once the report is approved."
export const ENGINE_DOWN_TEXT = "The page engine didn't respond. Try again in a minute."
export const TOO_LONG_TEXT = "The preview took too long. Try again."
export const GENERIC_ERROR_TEXT = "Couldn't build the preview. Try again."
export const EMPTY_PREVIEW_TEXT = "The preview came back empty. Try again."

/** A server sentence longer than this is cut, so one bad answer can't fill the screen. */
export const MAX_DETAIL_CHARS = 300

/** Raised when the server answered "OK" but sent no page to show. */
export class EmptyPreviewError extends Error {
  constructor() {
    super(EMPTY_PREVIEW_TEXT)
    this.name = "EmptyPreviewError"
  }
}

/** The parts of a failed request this screen looks at (see ApiError in lib/api/client). */
interface FailedRequest {
  status?: number
  code?: string | null
  error?: unknown
  details?: unknown
  response?: { data?: unknown }
}

/** A whole number of at least 0, or 0 for anything that is not a number. */
function countOrZero(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0
  return Math.floor(value)
}

/** The non-empty strings of a list, trimmed. Anything that is not a list gives []. */
function cleanNotes(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const notes: string[] = []
  for (const item of value) {
    if (typeof item !== "string") continue
    const note = item.trim()
    if (note) notes.push(note)
  }
  return notes
}

/**
 * Read the server's answer to a preview build.
 *
 * The page is shown as is, so it is checked here rather than trusted: a
 * missing or blank `html` means there is nothing to show, and odd notes or
 * counts are tidied instead of breaking the screen.
 *
 * @param raw the response body
 * @param withoutPage the build asked for no page (an instant option): then
 *        an answer without `html` is expected, and its html is ""
 * @returns the preview, or null when there is no page in it (or, without a
 *          page, when it is not a preview answer at all)
 */
export function previewFromResponse(raw: unknown, withoutPage = false): DigitalReportPreview | null {
  if (!raw || typeof raw !== "object") return null
  const body = raw as Record<string, unknown>
  const hasPage = typeof body.html === "string" && body.html.trim() !== ""
  if (withoutPage ? typeof body.fingerprint !== "string" || !body.fingerprint : !hasPage) return null

  const counts = (body.counts && typeof body.counts === "object" ? body.counts : {}) as Record<
    string,
    unknown
  >
  const preview: DigitalReportPreview = {
    html: hasPage ? (body.html as string) : "",
    notes: cleanNotes(body.notes),
    counts: {
      pages: countOrZero(counts.pages),
      scenes: countOrZero(counts.scenes),
      figures: countOrZero(counts.figures),
      tables: countOrZero(counts.tables),
      sections: countOrZero(counts.sections),
      text_only_sections: countOrZero(counts.text_only_sections),
    },
    scenes: cleanScenes(body.scenes),
    layout: cleanLayout(body.layout),
    fingerprint: typeof body.fingerprint === "string" ? body.fingerprint : "",
    saved: cleanSaved(body.saved),
    design: cleanDesign(body.design),
    repairs: cleanRepairs(body.repairs),
    ai_design: cleanAiDesign(body.ai_design),
  }
  if (typeof body.arranged_by_ai === "boolean") preview.arranged_by_ai = body.arranged_by_ai
  const assistant = cleanAssistant(body.assistant)
  if (assistant) preview.assistant = assistant
  return preview
}

// ---------------------------------------------------------------------------
// The design (design studio, 2026-12-14): read from the server, never trusted.
// ---------------------------------------------------------------------------

/** The twelve design parts, in the catalogue's order. */
export const DESIGN_PART_KEYS: readonly DesignPartKey[] = [
  "fonts", "headings", "titles", "reading", "colour", "palette", "surface", "shape", "depth", "spacing",
  "width", "accent", "kickers", "buttons",
  "home", "contents", "layout", "sections",
  "cover", "opener", "header", "navigation", "next", "dividers", "footer", "motion", "figures", "tables",
  "charts",
]

/** True for one of the design part keys. */
export function isDesignPartKey(value: unknown): value is DesignPartKey {
  return typeof value === "string" && (DESIGN_PART_KEYS as readonly string[]).includes(value)
}

/** A short plain key ("classic", "stand_out"), or null. Keys are only used as lookups. */
function shortKey(value: unknown): string | null {
  return typeof value === "string" && /^[a-z_]{1,24}$/.test(value) ? value : null
}

/** A design with every part set to a short key, or null when any part is missing. */
export function cleanDesign(value: unknown): SiteDesign | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const design = {} as SiteDesign
  for (const part of DESIGN_PART_KEYS) {
    const option = shortKey(raw[part])
    if (option === null) return null
    design[part] = option
  }
  return design
}

/** The choices the site can't draw yet; anything malformed is left out. */
export function cleanRepairs(value: unknown): DesignRepair[] {
  if (!Array.isArray(value)) return []
  const repairs: DesignRepair[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const raw = item as Record<string, unknown>
    const chosen = shortKey(raw.chosen)
    const shown = shortKey(raw.shown)
    if (!isDesignPartKey(raw.part) || !chosen || !shown || typeof raw.reason !== "string") continue
    repairs.push({ part: raw.part, chosen, shown, reason: raw.reason.trim().slice(0, MAX_DETAIL_CHARS) })
  }
  return repairs
}

/** One change the assistant reports, or null. */
function cleanAssistantChange(value: unknown): AssistantChange | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  if (raw.kind === "design") {
    const option = shortKey(raw.option)
    return isDesignPartKey(raw.part) && option ? { kind: "design", part: raw.part, option } : null
  }
  if (raw.kind !== "block" || typeof raw.block !== "string" || raw.block.length > 200) return null
  if (raw.action === "look") {
    const look = shortKey(raw.look)
    return look ? { kind: "block", block: raw.block, action: "look", look } : null
  }
  if (raw.action === "move" && (raw.direction === "up" || raw.direction === "down")) {
    return { kind: "block", block: raw.block, action: "move", direction: raw.direction }
  }
  return null
}

/** The assistant's answer, tidied; undefined when there is none. */
export function cleanAssistant(value: unknown): AssistantAnswer | undefined {
  if (!value || typeof value !== "object") return undefined
  const raw = value as Record<string, unknown>
  const changes: AssistantChange[] = []
  for (const item of Array.isArray(raw.changes) ? raw.changes : []) {
    const change = cleanAssistantChange(item)
    if (change) changes.push(change)
  }
  const suggestions = (Array.isArray(raw.suggestions) ? raw.suggestions : []).filter(isDesignPartKey).slice(0, 4)
  return {
    reply: textOrEmpty(raw.reply).trim().slice(0, MAX_DETAIL_CHARS),
    changes,
    suggestions,
    cannot: textOrEmpty(raw.cannot).trim().slice(0, MAX_DETAIL_CHARS),
  }
}

/** The PM's brief: only short keys. */
export function cleanBrief(value: unknown): DesignBrief {
  const brief: DesignBrief = {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return brief
  const raw = value as Record<string, unknown>
  for (const key of ["feel", "readers", "stand_out", "colour"] as const) {
    const answer = shortKey(raw[key])
    if (answer) brief[key] = answer
  }
  return brief
}

/** One option of the catalogue, or null. */
function cleanOption(value: unknown): DesignOption | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  const key = shortKey(raw.key)
  if (!key || typeof raw.name !== "string" || !raw.name.trim()) return null
  const option: DesignOption = { key, name: raw.name.trim(), line: textOrEmpty(raw.line).trim() }
  // Only a real true: anything else builds the website again (the safe way).
  if (raw.instant === true) option.instant = true
  return option
}

/** The options of a list, or [] when any is unreadable. */
function cleanOptions(value: unknown): DesignOption[] {
  if (!Array.isArray(value)) return []
  const options: DesignOption[] = []
  for (const item of value) {
    const option = cleanOption(item)
    if (!option) return []
    options.push(option)
  }
  return options
}

/**
 * The parts and questions the studio offers, or null when the server sent
 * none (then the studio still works, without its menus).
 */
export function cleanCatalogue(value: unknown): DesignCatalogue | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  const defaults = cleanDesign(raw.defaults)
  if (!defaults || !Array.isArray(raw.parts) || !Array.isArray(raw.brief_questions)) return null
  const parts: DesignPart[] = []
  for (const item of raw.parts) {
    const part = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const options = cleanOptions(part.options)
    if (!isDesignPartKey(part.key) || typeof part.name !== "string" || options.length === 0) continue
    const piece = part.piece === "cover" || part.piece === "opener" || part.piece === "navigation" ? part.piece : undefined
    parts.push({ key: part.key, name: part.name, about: textOrEmpty(part.about), options, ...(piece ? { piece } : {}) })
  }
  const questions: BriefQuestion[] = []
  for (const item of raw.brief_questions) {
    const question = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const answers = cleanOptions(question.answers)
    const key = question.key
    if ((key !== "feel" && key !== "readers" && key !== "stand_out" && key !== "colour") ||
        typeof question.question !== "string" || answers.length === 0) continue
    questions.push({ key, question: question.question, answers })
  }
  const directions: DesignDirection[] = []
  for (const item of Array.isArray(raw.directions) ? raw.directions : []) {
    const direction = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const key = shortKey(direction.key)
    const design = cleanDesign(direction.design)
    if (!key || !design || typeof direction.name !== "string" || !direction.name.trim()) continue
    directions.push({ key, name: direction.name.trim(), line: textOrEmpty(direction.line).trim(), design })
  }
  return { parts, directions, brief_questions: questions, defaults, templates: cleanTemplates(raw.templates) }
}

/** A known template key, or null. */
export function cleanTemplate(value: unknown): TemplateKey | null {
  return value === "showcase" || value === "minimal" ? value : null
}

/** The catalogue's templates, checked (only known keys, only known parts). */
function cleanTemplates(value: unknown): WebsiteTemplate[] {
  const templates: WebsiteTemplate[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const raw = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    const key = cleanTemplate(raw.key)
    if (!key || typeof raw.name !== "string" || !raw.name.trim()) continue
    const parts = (Array.isArray(raw.parts) ? raw.parts : []).filter(isDesignPartKey)
    templates.push({ key, name: raw.name.trim(), line: textOrEmpty(raw.line).trim(), parts })
  }
  return templates
}

/** The option parts a template offers (every part when the template or its list is unknown). */
export function partsOfTemplate(catalogue: DesignCatalogue | null, template: TemplateKey | null | undefined): DesignPartKey[] {
  const all = (catalogue?.parts ?? []).map((part) => part.key)
  const found = catalogue?.templates.find((item) => item.key === template)
  return found && found.parts.length ? all.filter((part) => found.parts.includes(part)) : all
}

const SCENE_TYPES: readonly SceneType[] = ["prose", "figures", "statement", "table", "people"]

/** A text field, or "" when it is not text. */
function textOrEmpty(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** One block's description, or null when it is not usable. */
function cleanScene(value: unknown): SceneInfo | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  const type = raw.type as SceneType
  if (!SCENE_TYPES.includes(type)) return null
  const variants = Array.isArray(raw.variants)
    ? raw.variants.filter((item): item is string => typeof item === "string")
    : []
  const variant = textOrEmpty(raw.variant)
  if (!variants.includes(variant)) return null
  return {
    type,
    variant,
    variants,
    label: textOrEmpty(raw.label),
    section: textOrEmpty(raw.section),
    page: textOrEmpty(raw.page),
    can_move_up: raw.can_move_up === true,
    can_move_down: raw.can_move_down === true,
    fixed_order: raw.fixed_order === true,
  }
}

/** The blocks by id; anything malformed is left out (it just can't be picked). */
function cleanScenes(value: unknown): Record<string, SceneInfo> {
  const scenes: Record<string, SceneInfo> = {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return scenes
  for (const [id, item] of Object.entries(value as Record<string, unknown>)) {
    const scene = cleanScene(item)
    if (scene) scenes[id] = scene
  }
  return scenes
}

/**
 * The layout a preview was built from (the PM's new draft), or null for the
 * standard arrangement. Kept whole: the browser sends it back unchanged and
 * the server checks it every time.
 */
export function cleanLayout(value: unknown): DigitalReportLayout | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  if (!raw.sections || typeof raw.sections !== "object" || Array.isArray(raw.sections)) return null
  return {
    ...raw,
    made_by: typeof raw.made_by === "string" ? raw.made_by : "pm",
    made_at: typeof raw.made_at === "string" ? raw.made_at : null,
    sections: raw.sections as Record<string, unknown>,
    home_figures: Array.isArray(raw.home_figures)
      ? raw.home_figures.filter((item): item is string => typeof item === "string")
      : [],
  }
}

/** The saved copy's info, or null when there is none (or it is unreadable). */
export function cleanSaved(value: unknown): SavedInfo | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  if (typeof raw.fingerprint !== "string" || !raw.fingerprint) return null
  return {
    fingerprint: raw.fingerprint,
    saved_at: typeof raw.saved_at === "string" ? raw.saved_at : null,
    saved_by: typeof raw.saved_by === "string" ? raw.saved_by : null,
  }
}

// ---------------------------------------------------------------------------
// Looks: what each one is called and does, in plain words (the look picker).
// ---------------------------------------------------------------------------

/** The name of a kind of block. */
export const SCENE_TYPE_NAMES: Record<SceneType, string> = {
  prose: "Text",
  figures: "Figures",
  statement: "Quote",
  table: "Table",
  people: "People",
}

/** Each look's name and one line about it, by block kind. */
export const VARIANT_TEXT: Record<SceneType, Record<string, { name: string; description: string }>> = {
  prose: {
    flow: { name: "Side heading", description: "The heading stays beside the text as you scroll." },
    columns: { name: "Two columns", description: "The heading across the top, the text in two columns." },
    focus: { name: "Focused", description: "One narrow, larger column, for a letter or key message." },
    lead: { name: "Big introduction", description: "The first paragraph set large, the rest below it." },
    card: { name: "Card", description: "The text on a raised panel with a coloured edge." },
  },
  figures: {
    cards: { name: "Cards", description: "A grid of cards that expand on hover." },
    spotlight: { name: "Spotlight", description: "The first figure huge across the screen, the rest as cards." },
    stack: { name: "Stacking deck", description: "Cards pin and pile up like a deck as you scroll." },
    band: { name: "Sliding band", description: "The cards slide sideways as you scroll down." },
    row: { name: "Row", description: "Every figure in one row, divided by thin rules." },
    list: { name: "List", description: "Label and value rows, like a financial statement." },
    big: { name: "Big numbers", description: "Each figure huge on its own line, the comparison beside it." },
    infographic: { name: "Infographic", description: "Rings, bars and arrows that show each figure at a glance." },
  },
  statement: {
    lit: { name: "Light-up words", description: "The words light up one by one as you scroll." },
    poster: { name: "Poster", description: "A full-width colour block with giant quote marks." },
    centred: { name: "Centred", description: "Calm and centred, the key phrase highlighted." },
    split: { name: "Split", description: "The quote mark and the name beside the quote." },
  },
  table: {
    table: { name: "Full table", description: "Every row, with the header and first column held in place." },
    chart: {
      name: "Chart",
      description: "Bars, a line or a donut that animate in, with the full table one click away.",
    },
    timeline: {
      name: "Timeline",
      description: "Each row a dated moment on a line that draws itself as you scroll.",
    },
  },
  people: {
    cards: { name: "Cards", description: "A grid of people that expand to their bio." },
    list: { name: "List", description: "Full-width rows, for a board or a long list." },
    wall: { name: "Wall", description: "Compact faces and names, many per row." },
  },
}

/** A look's name ("Spotlight"), or the raw key when it is unknown. */
export function variantName(type: SceneType, variant: string): string {
  return VARIANT_TEXT[type]?.[variant]?.name ?? variant
}

/** A look's one-line description, or "" when it is unknown. */
export function variantDescription(type: SceneType, variant: string): string {
  return VARIANT_TEXT[type]?.[variant]?.description ?? ""
}

/** A date and time as "13 Dec 2026, 10:42" (local time), or "" when unreadable. */
export function whenText(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  })
}

/** The line about who arranged the website ("Arranged by AI · 13 Dec 2026, 10:42"). */
export function layoutStatusText(layout: Pick<DigitalReportLayout, "made_by" | "made_at"> | null): string {
  if (!layout) return "Standard layout"
  const when = whenText(layout.made_at)
  const who =
    layout.made_by === "ai" ? "Arranged by AI" : layout.made_by === "pm" ? "Your arrangement" : "Standard layout"
  return when ? `${who} · ${when}` : who
}

// ---------------------------------------------------------------------------
// Messages from the preview frame (edit mode).
// ---------------------------------------------------------------------------

/**
 * What the website says to the studio (edit mode):
 * - ready: a (re)built website has loaded and can take messages;
 * - pick: the PM selected a piece in Select mode ("scene:<id>", "part:cover"…);
 * - pick-cancel: the PM left Select mode or let go of the piece (Esc);
 * - focus: after an edit, the website opened on this block;
 * - page / scroll: where the PM is reading (to come back there after a rebuild).
 */
export type FrameMessage =
  | { type: "ready" }
  | { type: "pick"; target: string; label: string }
  | { type: "pick-cancel" }
  | { type: "focus"; id: string }
  | { type: "page"; id: string }
  | { type: "scroll"; page: string; ratio: number; anchor: ReadingAnchor | null }

/**
 * The piece on the website's reading line (a third of the way down the
 * window): its pick name, how far into it the line is (0 to 1), and, when the
 * line falls between pieces, the gap to the next one in pixels. A rebuild
 * puts the same piece back at the same spot (2026-12-16,
 * Centriton/.claude/plans/digital-report-studio-keep-place.md).
 */
export interface ReadingAnchor {
  value: string
  share: number
  gap: number
}

/** A reading anchor from the website, checked; null when it isn't a usable one. */
function readingAnchorFrom(value: unknown): ReadingAnchor | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  if (!isPickTarget(raw.value)) return null
  if (typeof raw.share !== "number" || !Number.isFinite(raw.share)) return null
  if (typeof raw.gap !== "number" || !Number.isFinite(raw.gap)) return null
  return { value: raw.value, share: Math.min(1, Math.max(0, raw.share)), gap: Math.min(4000, Math.max(-4000, raw.gap)) }
}

/** A piece's pick value: "scene:<block id>" or "part:<name>[:<page id>]". */
export function isPickTarget(value: unknown): value is string {
  return typeof value === "string" && /^(scene:[A-Za-z0-9._=-]{1,190}|part:[a-z]{1,20}(:[A-Za-z0-9._-]{1,80})?)$/.test(value)
}

/** A short id (a block or a page), or null. */
function frameId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= 200 ? value : null
}

/**
 * Read a postMessage from the preview frame, or null when it isn't one of ours.
 *
 * The frame is sandboxed with no origin of its own, so the SOURCE window is
 * what the caller checks; this checks the shape. Ids and labels stay short
 * plain strings, only ever used as lookup keys or shown as text.
 */
export function readFrameMessage(data: unknown): FrameMessage | null {
  if (!data || typeof data !== "object") return null
  const raw = data as Record<string, unknown>
  if (raw.source !== "digital-report") return null
  if (raw.type === "ready" || raw.type === "pick-cancel") return { type: raw.type }
  if (raw.type === "pick") {
    if (!isPickTarget(raw.target)) return null
    const label = typeof raw.label === "string" ? raw.label.slice(0, 80) : ""
    return { type: "pick", target: raw.target, label }
  }
  if (raw.type === "focus" || raw.type === "page") {
    const id = frameId(raw.id)
    return id ? { type: raw.type, id } : null
  }
  if (raw.type === "scroll") {
    const page = frameId(raw.page)
    const ratio = typeof raw.ratio === "number" && Number.isFinite(raw.ratio) ? Math.min(1, Math.max(0, raw.ratio)) : null
    // A website built before 2026-12-16 sends no anchor: the share of the page is used alone.
    return page && ratio !== null ? { type: "scroll", page, ratio, anchor: readingAnchorFrom(raw.anchor) } : null
  }
  return null
}

// ---------------------------------------------------------------------------
// Saved or not (Save and Download are never both on).
// ---------------------------------------------------------------------------

/**
 * Where the PM's work stands:
 * - "none": nothing saved yet (before the first build);
 * - "saved": what is on screen is the saved copy;
 * - "unsaved": the PM changed something (a look, a move, the pages);
 * - "changed": the PM changed nothing, but the report did (Create Design, the
 *   brand), so the saved copy is out of date.
 */
export type SaveState = "none" | "saved" | "unsaved" | "changed"

/** What decides the save state. */
export interface SaveStateInput {
  saved: SavedInfo | null
  /** The fingerprint of the preview on screen, or null before one is built. */
  previewFingerprint: string | null
  /** The PM's pages have edits that are not saved. */
  pagesChanged: boolean
  /** The PM's layout draft is not the saved layout. */
  layoutChanged: boolean
  /**
   * A build of the draft is on its way, so the preview's fingerprint is the
   * one from before the change. Until it answers, the draft alone decides:
   * changed from the saved copy = unsaved at once (it used to say "Saved"
   * until the build answered), back to it = saved (not a false "the report
   * changed"). The answer then settles "changed" as usual.
   */
  draftPending?: boolean
}

/** The save state (see SaveState). The fingerprint decides when the website itself is the same. */
export function saveStateOf(input: SaveStateInput): SaveState {
  if (!input.saved) return "none"
  if (input.pagesChanged) return "unsaved"
  if (input.draftPending) return input.layoutChanged ? "unsaved" : "saved"
  if (input.previewFingerprint === null || input.previewFingerprint === input.saved.fingerprint) return "saved"
  return input.layoutChanged ? "unsaved" : "changed"
}

/** A value with its object keys sorted, so two equal layouts give the same text. */
function sortedValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedValue)
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortedValue((value as Record<string, unknown>)[key])
    }
    return sorted
  }
  return value
}

/** True when two layouts hold the same blocks, looks and order (who made them, and when, aside). */
export function sameLayout(first: DigitalReportLayout | null, second: DigitalReportLayout | null): boolean {
  const key = (layout: DigitalReportLayout | null) =>
    layout ? JSON.stringify(sortedValue({ sections: layout.sections, home: layout.home_figures })) : "standard"
  return key(first) === key(second)
}

/** A time as "14:38" when it is today, else "13 Dec, 14:38"; "" when unreadable. */
export function savedWhenText(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  if (date.toDateString() === now.toDateString()) return time
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`
}

/** The status pill's words. */
export function saveStatusText(state: SaveState, saved: SavedInfo | null, now: Date = new Date()): string {
  if (state === "none") return "Not saved yet"
  if (state === "unsaved") return "Unsaved changes"
  if (state === "changed") return "The report changed since you saved"
  const when = savedWhenText(saved?.saved_at, now)
  return when ? `Saved · ${when}` : "Saved"
}

/**
 * The downloaded file's name, from the server's Content-Disposition header:
 * kept only when it is a plain "something.html" (no folders, no odd
 * characters), else "digital-report.html".
 */
export function downloadFileName(disposition: string): string {
  const match = /filename="([^"]+)"/.exec(disposition)
  const name = match ? match[1] : ""
  return /^[\w.-]+\.html$/.test(name) && !name.startsWith(".") ? name : "digital-report.html"
}

/** Why Download is greyed out, or null when it can be used. */
export function downloadBlockedReason(state: SaveState, hasPreview: boolean): string | null {
  if (!hasPreview || state === "none") return "Build the digital report first."
  if (state !== "saved") return "Save your changes first, then download."
  return null
}

/** What to tell the PM when a layout edit, a save or a download fails. */
export function actionErrorText(error: unknown, fallback: string): string {
  const failed = (error && typeof error === "object" ? error : {}) as FailedRequest
  if (failed.status === 409) return backendDetail(failed) ?? APPROVAL_NEEDED_TEXT
  if (failed.status === 502) return backendDetail(failed) ?? ENGINE_DOWN_TEXT
  if (tookTooLong(failed)) return TOO_LONG_TEXT
  if (failed.status !== undefined && failed.status >= 500) return fallback
  return backendDetail(failed) ?? fallback
}

/** Cut a sentence to MAX_DETAIL_CHARS, ending in "…" when it was cut. */
function shortened(text: string): string {
  if (text.length <= MAX_DETAIL_CHARS) return text
  return `${text.slice(0, MAX_DETAIL_CHARS - 1).trimEnd()}…`
}

/**
 * The plain sentence the server put in `detail`, if there is one.
 *
 * Read from the JSON body only. A gateway's own error page (HTML) never has a
 * `detail`, so it can't end up on screen.
 */
function backendDetail(error: FailedRequest): string | null {
  const candidates = [
    (error.details as { detail?: unknown } | null | undefined)?.detail,
    (error.response?.data as { detail?: unknown } | null | undefined)?.detail,
  ]
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return shortened(candidate.trim())
  }
  return null
}

/** True when the browser gave up waiting, or never reached the server. */
function tookTooLong(error: FailedRequest): boolean {
  const transportCodes = ["ECONNABORTED", "ETIMEDOUT", "ERR_NETWORK"]
  if (error.code && transportCodes.includes(error.code)) return true
  if (error.error === "TIMEOUT" || error.error === "NETWORK") return true
  // A proxy in front of the server that stopped waiting.
  return error.status === 504
}

/**
 * What to tell the PM when a build fails.
 *
 * 409 means the report is not approved yet. 502 means the page engine failed,
 * and the server says so in words. A timeout or a dropped connection gets one
 * sentence the PM can act on. Anything else shows the server's own sentence,
 * or a general one.
 *
 * @param error whatever the build call rejected with
 * @returns one plain sentence
 */
export function previewErrorText(error: unknown): string {
  if (error instanceof EmptyPreviewError) return EMPTY_PREVIEW_TEXT
  const failed = (error && typeof error === "object" ? error : {}) as FailedRequest

  if (failed.status === 409) return APPROVAL_NEEDED_TEXT
  if (failed.status === 502) return backendDetail(failed) ?? ENGINE_DOWN_TEXT
  if (tookTooLong(failed)) return TOO_LONG_TEXT
  // A crash's detail is a stack-trace kind of message, not something to show.
  if (failed.status !== undefined && failed.status >= 500) return GENERIC_ERROR_TEXT
  return backendDetail(failed) ?? GENERIC_ERROR_TEXT
}

/** "1 page", "9 pages". */
function countText(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/**
 * One line about what the preview holds, e.g. "9 pages · 42 figures · 6 tables".
 *
 * Figures and tables are left out when there are none, so a text-only report
 * doesn't read "0 figures · 0 tables".
 */
export function countsSummary(counts: DigitalReportCounts): string {
  const parts = [countText(counts.pages, "page", "pages")]
  if (counts.figures > 0) parts.push(countText(counts.figures, "figure", "figures"))
  if (counts.tables > 0) parts.push(countText(counts.tables, "table", "tables"))
  return parts.join(" · ")
}

/** The build button's words: before the first build, after it, and while building. */
export function buildButtonLabel(hasPreview: boolean, building: boolean): string {
  if (building) return "Building…"
  if (hasPreview) return "Rebuild"
  return "Build digital report"
}
