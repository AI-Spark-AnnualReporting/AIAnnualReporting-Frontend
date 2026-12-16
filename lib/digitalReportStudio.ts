/**
 * The digital report design studio's small rules: what the PM has selected,
 * which options to offer for it, the words the conversation uses, the typed
 * request's limits, and Undo.
 *
 * Pure functions, so they run under plain node (see digitalReportStudio.test.ts).
 * Plans: Centriton/.claude/plans/digital-report-design-studio.md,
 * digital-report-studio-speed.md (instant options).
 */

import type {
  AiDesign, AssistantChange, BriefQuestion, DesignBrief, DesignCatalogue, DesignDirection, DesignPart, DesignPartKey,
  DesignRepair, DigitalReportLayout, SceneInfo, SiteDesign,
} from "./api/digitalReport.ts"
import { DESIGN_PART_KEYS, SCENE_TYPE_NAMES, variantName } from "./digitalReport.ts"

/** The longest typed request to the AI designer (the server refuses longer ones too). */
export const MAX_MESSAGE_CHARS = 600
/** The character counter shows from here on. */
export const SHOW_COUNTER_FROM = 450
/** Undo goes back through this many changes of the session, newest first. */
export const MAX_UNDO = 40

// ---------------------------------------------------------------------------
// What the PM selected on the page
// ---------------------------------------------------------------------------

/** A selected piece of the website. */
export interface StudioTarget {
  /** As the website names it: "scene:<id>" or "part:cover", "part:opener:<page>"… */
  value: string
  kind: "scene" | "piece"
  /** The block's id, for a scene. */
  sceneId: string | null
  /** The piece ("cover", "opener", "navigation", "glance", "next"), for a piece. */
  piece: string | null
}

/** The piece names the website can send. */
const PIECE_NAMES: Record<string, string> = {
  cover: "Cover",
  opener: "Chapter openers",
  navigation: "Navigation",
  glance: "At a glance",
  contents: "Chapter list",
  home: "Home page",
  next: "Up next",
}

/** Read a pick value into a target, or null when it isn't one the studio knows. */
export function targetFrom(value: string | null | undefined): StudioTarget | null {
  if (!value) return null
  if (value.startsWith("scene:")) {
    const sceneId = value.slice("scene:".length)
    return sceneId ? { value, kind: "scene", sceneId, piece: null } : null
  }
  if (value.startsWith("part:")) {
    const piece = value.slice("part:".length).split(":")[0]
    return piece in PIECE_NAMES ? { value, kind: "piece", sceneId: null, piece } : null
  }
  return null
}

/** The selection chip's words: "Figures · Investment opportunity", "Cover". */
export function targetTitle(target: StudioTarget, scenes: Record<string, SceneInfo>): string {
  if (target.kind === "piece") return PIECE_NAMES[target.piece ?? ""] ?? "Selected piece"
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  if (!scene) return "Selected block"
  const name = SCENE_TYPE_NAMES[scene.type] ?? "Block"
  return scene.section ? `${name} · ${scene.section}` : name
}

/** The design parts that shape a selected piece, most relevant first. */
export function partsForTarget(target: StudioTarget | null, scenes: Record<string, SceneInfo>): DesignPartKey[] {
  if (!target) return []
  if (target.kind === "piece") {
    if (target.piece === "cover") return ["cover", "headings"]
    if (target.piece === "opener") return ["opener", "accent"]
    if (target.piece === "navigation") return ["header", "navigation"]
    if (target.piece === "glance") return ["home", "figures"]
    if (target.piece === "contents") return ["contents", "home"]
    if (target.piece === "home") return ["home", "contents"]
    if (target.piece === "next") return ["next", "dividers"]
    return ["headings", "motion"]
  }
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  if (!scene) return []
  // A chart is a table drawn with the "chart" look.
  if (scene.type === "table" && scene.variant === "chart") return ["charts", "tables"]
  const byType: Record<string, DesignPartKey[]> = {
    figures: ["figures"],
    table: ["tables"],
    statement: ["titles", "layout"],
    prose: ["layout", "fonts", "spacing", "reading"],
    people: ["shape", "depth"],
  }
  return byType[scene.type] ?? []
}

/** The line under a part's options when the PM selected one piece: the change is site-wide. */
export function siteWideNote(part: DesignPart): string {
  if (part.key === "opener") return "This changes every chapter opener, so the website stays consistent."
  if (part.key === "navigation") return "This changes the navigation on every page."
  if (part.key === "cover") return "The cover appears once, on the first screen."
  if (part.key === "home" || part.key === "contents") return "This is the home page, after the cover."
  if (part.key === "layout") return "This lays out every page the same way."
  return `${part.name} changes the whole website, so every page stays consistent.`
}

/** The text box's hint, after what is selected. */
export function placeholderFor(target: StudioTarget | null, scenes: Record<string, SceneInfo>): string {
  if (!target) return "Ask for a change, e.g. calmer colours"
  if (target.kind === "piece") return `Ask about the ${targetTitle(target, scenes).toLowerCase()}…`
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  const name = scene ? (SCENE_TYPE_NAMES[scene.type] ?? "block").toLowerCase() : "block"
  return `Ask about this ${name}…`
}

// ---------------------------------------------------------------------------
// The typed request
// ---------------------------------------------------------------------------

/** The request with its spaces tidied (what is sent and counted). */
export function tidyMessage(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ")
}

/** Why the request can't be sent yet, or null. Same rules as the server. */
export function messageProblem(text: string): string | null {
  const tidy = tidyMessage(text)
  if (!tidy) return "Type what you would like to change."
  if (tidy.length > MAX_MESSAGE_CHARS) return `Keep the request to ${MAX_MESSAGE_CHARS} characters or fewer.`
  return null
}

/** "164 / 200" once the request is long enough to need it, else null. */
export function counterText(text: string): string | null {
  const length = tidyMessage(text).length
  return length >= SHOW_COUNTER_FROM ? `${length} / ${MAX_MESSAGE_CHARS}` : null
}

// ---------------------------------------------------------------------------
// The catalogue, in words
// ---------------------------------------------------------------------------

/** A part of the catalogue, or undefined. */
export function findPart(catalogue: DesignCatalogue | null, key: DesignPartKey): DesignPart | undefined {
  return catalogue?.parts.find((part) => part.key === key)
}

/** An option's name ("Sharp"), or the key itself when the catalogue doesn't have it. */
export function optionName(catalogue: DesignCatalogue | null, part: DesignPartKey, option: string): string {
  return findPart(catalogue, part)?.options.find((item) => item.key === option)?.name ?? option
}

/** A part's name ("Shape"), or the key. */
export function partName(catalogue: DesignCatalogue | null, part: DesignPartKey): string {
  return findPart(catalogue, part)?.name ?? part
}

/** The parts where two designs differ, with the second design's option. */
export function designDifferences(before: SiteDesign | null, after: SiteDesign | null): { part: DesignPartKey; option: string }[] {
  const changes: { part: DesignPartKey; option: string }[] = []
  if (!after) return changes
  for (const part of DESIGN_PART_KEYS) {
    if (!before || before[part] !== after[part]) changes.push({ part, option: after[part] })
  }
  return changes
}

/** A change as a short chip: "Shape → Sharp", "Figures block → Spotlight", "Moved up". */
export function changeText(
  catalogue: DesignCatalogue | null,
  change: AssistantChange,
  scenes: Record<string, SceneInfo>,
): string {
  if (change.kind === "design") return `${partName(catalogue, change.part)} → ${optionName(catalogue, change.part, change.option)}`
  const scene = scenes[change.block]
  const name = scene ? (SCENE_TYPE_NAMES[scene.type] ?? "Block") : "Block"
  if (change.action === "look") return `${name} → ${scene ? variantName(scene.type, change.look) : change.look}`
  return `${name} moved ${change.direction}`
}

/**
 * The design as chips: its style first ("Style: Swiss precise"), then the
 * parts that differ from that style (or from the defaults when it is the
 * PM's own style), e.g. "Fonts: Classic".
 */
export function designSummary(catalogue: DesignCatalogue | null, design: SiteDesign | null): string[] {
  if (!catalogue || !design) return []
  const closest = closestDirection(catalogue, design)
  const base = closest ? closest.direction.design : catalogue.defaults
  const chips: string[] = [`Style: ${styleName(catalogue, design)}`]
  for (const part of catalogue.parts) {
    if (design[part.key] !== base[part.key]) {
      chips.push(`${part.name}: ${optionName(catalogue, part.key, design[part.key])}`)
    }
  }
  return chips
}

// ---------------------------------------------------------------------------
// Style directions and the grouped topics
// ---------------------------------------------------------------------------

/** The topics, grouped as the topic row shows them. */
export const TOPIC_GROUPS: { label: string; parts: DesignPartKey[] }[] = [
  { label: "Look", parts: ["fonts", "headings", "titles", "reading", "shape", "spacing", "accent", "kickers", "motion"] },
  { label: "Colour", parts: ["colour", "palette", "surface", "depth"] },
  { label: "Pages", parts: ["home", "contents", "layout", "width", "sections", "cover", "opener", "next", "footer"] },
  { label: "Navigation", parts: ["header", "navigation"] },
  { label: "Details", parts: ["buttons", "dividers", "figures", "tables", "charts"] },
]

/** The label of the topic group a part belongs to (the first group when it is in none). */
export function groupOfPart(part: DesignPartKey): string {
  for (const group of TOPIC_GROUPS) {
    if (group.parts.includes(part)) return group.label
  }
  return TOPIC_GROUPS[0].label
}

/** The group the PM last picked, and the topic that was open at that moment. */
export interface GroupChoice {
  label: string
  openPart: DesignPartKey | null
}

/**
 * The topic group the row shows: the PM's last pick, unless another topic
 * opened since (from the page or the assistant): then the row follows that
 * topic, so its chip is always in view.
 */
export function shownGroupLabel(choice: GroupChoice | null, openPart: DesignPartKey | null): string {
  if (openPart && (!choice || choice.openPart !== openPart)) return groupOfPart(openPart)
  return choice ? choice.label : TOPIC_GROUPS[0].label
}

/** Up to this many parts may differ and the design still counts as "based on" a style. */
export const ADJUSTED_LIMIT = 5

/** How many parts two designs differ in. */
export function partsDiffering(first: SiteDesign, second: SiteDesign): number {
  return designDifferences(first, second).length
}

/**
 * The style direction a design is closest to: {direction, differing} with the
 * fewest differing parts, or null when none is within ADJUSTED_LIMIT (the PM's
 * own style).
 */
export function closestDirection(
  catalogue: DesignCatalogue | null,
  design: SiteDesign | null,
): { direction: DesignDirection; differing: number } | null {
  if (!catalogue || !design) return null
  let best: { direction: DesignDirection; differing: number } | null = null
  for (const direction of catalogue.directions) {
    const differing = partsDiffering(direction.design, design)
    if (best === null || differing < best.differing) best = { direction, differing }
  }
  return best && best.differing <= ADJUSTED_LIMIT ? best : null
}

/** "Swiss precise", "Swiss precise, adjusted", or "The standard design" / "Your own style". */
export function styleName(catalogue: DesignCatalogue | null, design: SiteDesign | null): string {
  if (!catalogue || !design) return ""
  if (partsDiffering(catalogue.defaults, design) === 0) return "The standard design"
  const closest = closestDirection(catalogue, design)
  if (!closest) return "Your own style"
  return closest.differing === 0 ? closest.direction.name : `${closest.direction.name}, adjusted`
}

/** The key of the direction a design matches exactly, or null. */
export function matchingDirection(catalogue: DesignCatalogue | null, design: SiteDesign | null): string | null {
  const closest = closestDirection(catalogue, design)
  return closest && closest.differing === 0 ? closest.direction.key : null
}

// ---------------------------------------------------------------------------
// The four questions of the first visit
// ---------------------------------------------------------------------------

/** The next unanswered question, or null when all are answered. */
export function nextQuestion(catalogue: DesignCatalogue | null, brief: DesignBrief): BriefQuestion | null {
  if (!catalogue) return null
  return catalogue.brief_questions.find((question) => !brief[question.key]) ?? null
}

/** The answer's name ("Calm and trustworthy"), or the key. */
export function answerName(catalogue: DesignCatalogue | null, question: BriefQuestion["key"], answer: string): string {
  const found = catalogue?.brief_questions.find((item) => item.key === question)
  return found?.answers.find((item) => item.key === answer)?.name ?? answer
}

/** "Question 2 of 4". */
export function questionProgress(catalogue: DesignCatalogue | null, brief: DesignBrief): string {
  const total = catalogue?.brief_questions.length ?? 0
  const answered = catalogue ? catalogue.brief_questions.filter((question) => brief[question.key]).length : 0
  return total ? `Question ${Math.min(answered + 1, total)} of ${total}` : ""
}

// ---------------------------------------------------------------------------
// Undo (this session only, never saved)
// ---------------------------------------------------------------------------

/** What Undo puts back: the design and layout from before one change. */
export interface UndoEntry {
  /** A number no other entry has (the conversation's Undo link points at it). */
  id: number
  /** The change, in words ("Shape → Sharp"). */
  label: string
  design: SiteDesign | null
  layout: DigitalReportLayout | null
  /** The AI designer's layer before the change (2026-12-16); undefined = not part of it. */
  aiDesign?: AiDesign | null
}

/** The stack with one more entry on top, keeping the newest MAX_UNDO. */
export function pushUndo(stack: UndoEntry[], entry: UndoEntry): UndoEntry[] {
  const next = [...stack, entry]
  return next.length > MAX_UNDO ? next.slice(next.length - MAX_UNDO) : next
}

/** True when a key press is Undo (Cmd+Z on a Mac, Ctrl+Z elsewhere), without Shift. */
export function isUndoKey(event: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): boolean {
  return event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey) && !event.shiftKey
}

/** True when the key press happens while typing (Undo then belongs to the text box). */
export function isTyping(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false
  const tag = (target.tagName ?? "").toLowerCase()
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable === true
}

// ---------------------------------------------------------------------------
// Instant options (2026-12-15): switched on the website the PM already sees
// Plan: Centriton/.claude/plans/digital-report-studio-speed.md
// ---------------------------------------------------------------------------

/** True when the catalogue marks this option instant (only a style switch on the page changes). */
export function isInstantOption(catalogue: DesignCatalogue | null, part: DesignPartKey, option: string): boolean {
  const found = catalogue?.parts.find((item) => item.key === part)
  return found?.options.find((item) => item.key === option)?.instant === true
}

/**
 * True when going from one design to the other only changes instant
 * options (both the old and the new option of every changed part), so the
 * website on screen can show it at once and the build behind it needs no
 * page. False when either design is missing.
 */
export function canSwitchInstantly(
  catalogue: DesignCatalogue | null,
  from: SiteDesign | null,
  to: SiteDesign | null,
): boolean {
  if (!catalogue || !from || !to) return false
  for (const part of DESIGN_PART_KEYS) {
    if (from[part] === to[part]) continue
    if (!isInstantOption(catalogue, part, from[part]) || !isInstantOption(catalogue, part, to[part])) return false
  }
  return true
}

/**
 * The design the website really draws: the chosen one with the combinations
 * it can't draw replaced. The server's repairs say which (a split cover with
 * no headline figures…); a repair only counts while its part is still the
 * option it repaired. Dramatic headings with Compact spacing needs no facts
 * about the report, so it is applied here too and never flashes.
 */
export function shownDesign(design: SiteDesign, repairs: DesignRepair[]): SiteDesign {
  const shown: SiteDesign = { ...design }
  for (const repair of repairs) {
    if (shown[repair.part] === repair.chosen) shown[repair.part] = repair.shown
  }
  if (shown.headings === "dramatic" && shown.spacing === "compact") shown.spacing = "balanced"
  return shown
}

/**
 * The style switches to send to one website: every part whose shown option
 * is instant, but only where that website's own option for the part is
 * instant too (a page drawn with the split cover has HTML that a "year"
 * switch would draw wrongly; it waits for its rebuild instead).
 *
 * @param frameDesign the design the website's page was built from (null: send nothing)
 * @param shown the design to show (shownDesign)
 */
export function instantSwitches(
  catalogue: DesignCatalogue | null,
  frameDesign: SiteDesign | null,
  shown: SiteDesign | null,
): Partial<Record<DesignPartKey, string>> {
  const switches: Partial<Record<DesignPartKey, string>> = {}
  if (!catalogue || !frameDesign || !shown) return switches
  for (const part of DESIGN_PART_KEYS) {
    if (isInstantOption(catalogue, part, shown[part]) && isInstantOption(catalogue, part, frameDesign[part])) {
      switches[part] = shown[part]
    }
  }
  return switches
}

// ---------------------------------------------------------------------------
// Preview on hover (2026-12-16)
// Plan: Centriton/.claude/plans/digital-report-studio-keep-place.md
// ---------------------------------------------------------------------------

/** The option card the PM's pointer (or keyboard focus) rests on. */
export interface OptionPreview {
  part: DesignPartKey
  option: string
}

/**
 * The design with a hovered option tried on, for the website to show (never
 * saved, never sent to the server). Only an instant option that differs from
 * the current choice is tried on: anything else would need a rebuild, too
 * slow to follow the pointer, so the design stays as it is.
 */
export function previewedDesign(
  catalogue: DesignCatalogue | null,
  design: SiteDesign | null,
  preview: OptionPreview | null,
): SiteDesign | null {
  if (!design || !preview) return design
  if (design[preview.part] === preview.option) return design
  if (!isInstantOption(catalogue, preview.part, preview.option)) return design
  return { ...design, [preview.part]: preview.option }
}
