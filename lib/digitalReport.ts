/**
 * The Digital report screen's small rules: reading the server's answer, what a
 * failed build says, how far the phone frame shrinks to fit, and the line that
 * sums up a preview.
 *
 * Pure functions, so they run under plain node (see digitalReport.test.ts).
 */

import type {
  DigitalReportCounts, DigitalReportPreview, LayoutSummary, PublishState, SceneInfo, SceneType,
} from "./api/digitalReport.ts"

export const APPROVAL_NEEDED_TEXT = "The digital report opens once the report is approved."
export const ENGINE_DOWN_TEXT = "The page engine didn't respond. Try again in a minute."
export const TOO_LONG_TEXT = "The preview took too long. Try again."
export const GENERIC_ERROR_TEXT = "Couldn't build the preview. Try again."
export const EMPTY_PREVIEW_TEXT = "The preview came back empty. Try again."

/** A server sentence longer than this is cut, so one bad answer can't fill the screen. */
export const MAX_DETAIL_CHARS = 300

/** The phone the preview imitates: a common modern phone, in CSS pixels. */
export const PHONE_SIZE = { width: 390, height: 844 } as const
/** The dark rim drawn around the phone screen, on each side. */
export const PHONE_BEZEL = 10
/** The space kept between the phone and the edge of the preview area. */
export const STAGE_PADDING = 24
/** Below this the phone is too small to read, so it stops shrinking (the area scrolls). */
export const MIN_PHONE_SCALE = 0.3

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
 * @returns the preview, or null when there is no page in it
 */
export function previewFromResponse(raw: unknown): DigitalReportPreview | null {
  if (!raw || typeof raw !== "object") return null
  const body = raw as Record<string, unknown>
  if (typeof body.html !== "string" || !body.html.trim()) return null

  const counts = (body.counts && typeof body.counts === "object" ? body.counts : {}) as Record<
    string,
    unknown
  >
  const preview: DigitalReportPreview = {
    html: body.html,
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
  }
  if (typeof body.arranged_by_ai === "boolean") preview.arranged_by_ai = body.arranged_by_ai
  return preview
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

/** The saved layout summary, or null. */
function cleanLayout(value: unknown): LayoutSummary | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  if (typeof raw.made_by !== "string") return null
  return { made_by: raw.made_by, made_at: typeof raw.made_at === "string" ? raw.made_at : null }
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
  },
  figures: {
    cards: { name: "Cards", description: "A grid of cards that expand on hover." },
    spotlight: { name: "Spotlight", description: "The first figure huge across the screen, the rest as cards." },
    stack: { name: "Stacking deck", description: "Cards pin and pile up like a deck as you scroll." },
    band: { name: "Sliding band", description: "The cards slide sideways as you scroll down." },
  },
  statement: {
    lit: { name: "Light-up words", description: "The words light up one by one as you scroll." },
    poster: { name: "Poster", description: "A full-width colour block with giant quote marks." },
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
export function layoutStatusText(layout: LayoutSummary | null): string {
  if (!layout) return "Standard layout"
  const when = whenText(layout.made_at)
  const who =
    layout.made_by === "ai" ? "Arranged by AI" : layout.made_by === "pm" ? "Your arrangement" : "Standard layout"
  return when ? `${who} · ${when}` : who
}

// ---------------------------------------------------------------------------
// Messages from the preview frame (edit mode).
// ---------------------------------------------------------------------------

/** What the website says to the app: a block was picked (or focused after an edit), or the page changed. */
export interface FrameMessage {
  type: "scene" | "focus" | "page"
  id: string
}

/**
 * Read a postMessage from the preview frame, or null when it isn't one of ours.
 *
 * The frame is sandboxed with no origin of its own, so the SOURCE window is
 * what the caller checks; this checks the shape, and the id stays a short
 * plain string that is only ever used as a lookup key.
 */
export function readFrameMessage(data: unknown): FrameMessage | null {
  if (!data || typeof data !== "object") return null
  const raw = data as Record<string, unknown>
  if (raw.source !== "digital-report") return null
  if (raw.type !== "scene" && raw.type !== "focus" && raw.type !== "page") return null
  if (typeof raw.id !== "string" || raw.id.length === 0 || raw.id.length > 200) return null
  return { type: raw.type, id: raw.id }
}

// ---------------------------------------------------------------------------
// Publishing.
// ---------------------------------------------------------------------------

/**
 * The public link of a published website.
 *
 * The server's own address when it knows it; otherwise Centriyon's address
 * (the app forwards /r/* to the server) plus the site's path. Null when
 * neither is known.
 */
export function publicLink(state: PublishState | null, centriyonBase: string): string | null {
  if (!state || !state.slug) return null
  if (state.url) return state.url
  const base = centriyonBase.replace(/\/+$/, "")
  return base ? `${base}/r/${state.slug}/` : null
}

/** The status line: live (which version, since when) or offline. */
export function publishStatusText(state: PublishState | null): string {
  if (!state) return "Not published yet"
  if (state.unpublished_at) return `Offline since ${whenText(state.unpublished_at) || "recently"}`
  const live = state.versions.find((version) => version.n === state.live_version)
  const when = whenText(live?.published_at ?? state.published_at ?? null)
  return when ? `Live: version ${state.live_version}, published ${when}` : `Live: version ${state.live_version}`
}

/** What to tell the PM when a layout edit or a publishing action fails. */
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

/**
 * How much to shrink the phone frame so all of it fits in the preview area.
 *
 * The website inside keeps its 390 px width (that is the point of the phone
 * view); only the picture of it gets smaller.
 *
 * @param stageWidth  width of the preview area, in CSS pixels
 * @param stageHeight height of the preview area, in CSS pixels
 * @returns a scale between MIN_PHONE_SCALE and 1, rounded down to 2 decimals
 */
export function phoneFrameScale(stageWidth: number, stageHeight: number): number {
  // Not measured yet (or hidden): show it at full size rather than at zero.
  if (!(stageWidth > 0) || !(stageHeight > 0)) return 1

  const frameWidth = PHONE_SIZE.width + 2 * PHONE_BEZEL
  const frameHeight = PHONE_SIZE.height + 2 * PHONE_BEZEL
  const roomWidth = stageWidth - 2 * STAGE_PADDING
  const roomHeight = stageHeight - 2 * STAGE_PADDING

  const scale = Math.min(1, roomWidth / frameWidth, roomHeight / frameHeight)
  const rounded = Math.floor(scale * 100) / 100
  return Math.max(MIN_PHONE_SCALE, rounded)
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
  return "Build preview"
}
