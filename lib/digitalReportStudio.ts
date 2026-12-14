/**
 * The digital report design studio's small rules: what the PM has selected,
 * which options to offer for it, the words the conversation uses, the typed
 * request's limits, and Undo.
 *
 * Pure functions, so they run under plain node (see digitalReportStudio.test.ts).
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import type {
  AssistantChange, BriefQuestion, DesignBrief, DesignCatalogue, DesignPart, DesignPartKey, DigitalReportLayout,
  SceneInfo, SiteDesign,
} from "./api/digitalReport.ts"
import { DESIGN_PART_KEYS, SCENE_TYPE_NAMES, variantName } from "./digitalReport.ts"

/** The longest typed request (the server refuses longer ones too). */
export const MAX_MESSAGE_CHARS = 200
/** The character counter shows from here on. */
export const SHOW_COUNTER_FROM = 150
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
    if (target.piece === "navigation") return ["navigation"]
    if (target.piece === "glance") return ["figures"]
    return ["headings", "motion"]
  }
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  if (!scene) return []
  const byType: Record<string, DesignPartKey[]> = {
    figures: ["figures"],
    table: ["tables"],
    statement: ["headings", "accent"],
    prose: ["fonts", "spacing"],
    people: ["shape"],
  }
  return byType[scene.type] ?? []
}

/** The line under a part's options when the PM selected one piece: the change is site-wide. */
export function siteWideNote(part: DesignPart): string {
  if (part.key === "opener") return "This changes every chapter opener, so the website stays consistent."
  if (part.key === "navigation") return "This changes the navigation on every page."
  if (part.key === "cover") return "The cover appears once, on the first screen."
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

/** The design's choices that differ from the defaults, as chips ("Fonts: Classic"). */
export function designSummary(catalogue: DesignCatalogue | null, design: SiteDesign | null): string[] {
  if (!catalogue || !design) return []
  const chips: string[] = []
  for (const part of catalogue.parts) {
    if (design[part.key] !== catalogue.defaults[part.key]) {
      chips.push(`${part.name}: ${optionName(catalogue, part.key, design[part.key])}`)
    }
  }
  return chips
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
