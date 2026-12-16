/**
 * The AI designer's run, as the studio shows it: the narration, the parts'
 * checklist and the result. Pure functions, so they run under plain node
 * (see digitalReportDesigner.test.ts).
 *
 * The server streams events (Server-Sent Events) while its LangGraph graph
 * works: narration, plan (the parts it will design), look, part_started,
 * part_done (with the pieces the website shows at once), part_failed,
 * done (the new AI design), error, end. Every event is read and checked
 * here before the studio uses it.
 *
 * Plan: Centriton/.claude/plans/digital-report-ai-designer.md
 */

import type { AiDesign, AiDesignPiece } from "./api/digitalReport.ts"

/** What the website on screen gets for one finished part (already checked by the engine). */
export interface LivePiece {
  style: string
  script: string
  fragments: { key: string; html: string }[]
}

/** One event of the designer's stream, checked. */
export type DesignerEvent =
  | { event: "narration"; text: string }
  | { event: "plan"; parts: string[]; names: Record<string, string> }
  | { event: "look"; style: string }
  | { event: "part_started"; part: string; name: string }
  | { event: "part_done"; part: string; name: string; note: string; live: LivePiece }
  | { event: "part_failed"; part: string; name: string; reason: string }
  | { event: "done"; aiDesign: AiDesign | null; summary: string; notes: string[] }
  | { event: "error"; message: string }
  | { event: "end" }

/** A part on the checklist. */
export interface RunPart {
  part: string
  name: string
  status: "waiting" | "working" | "done" | "failed"
  note: string
}

/** One run of the designer (one request). */
export interface DesignRun {
  id: number
  kind: "design" | "change"
  status: "running" | "done" | "failed" | "stopped"
  /** The PM's request ("" = design my website). */
  request: string
  narration: string[]
  parts: RunPart[]
  summary: string
  notes: string[]
  error: string
  /** The finished design (only when done). */
  result: AiDesign | null
}

const PART_KEY = /^[a-z]{1,20}$/
const MAX_TEXT = 600
const MAX_PIECE = 400_000
/** The narration keeps its newest lines only. */
const MAX_NARRATION = 8

/** A plain string, cut to a length; "" for anything else. */
function text(value: unknown, limit = MAX_TEXT): string {
  return typeof value === "string" ? value.slice(0, limit) : ""
}

/** A part name the designer knows, or null. */
function partKey(value: unknown): string | null {
  return typeof value === "string" && PART_KEY.test(value) ? value : null
}

/** One part's layer pieces, text only. */
function piece(value: unknown): AiDesignPiece {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>
  const clean: AiDesignPiece = {}
  for (const key of ["css", "global_css", "js", "html"] as const) {
    const part = raw[key]
    if (typeof part === "string" && part.trim() && part.length <= MAX_PIECE) clean[key] = part
  }
  return clean
}

/** An AI design from the server, checked; null when there is none. */
export function cleanAiDesign(value: unknown): AiDesign | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  const parts: Record<string, AiDesignPiece> = {}
  const rawParts = (raw.parts && typeof raw.parts === "object" ? raw.parts : {}) as Record<string, unknown>
  for (const [name, entry] of Object.entries(rawParts)) {
    const key = partKey(name)
    const clean = piece(entry)
    if (key && Object.keys(clean).length) parts[key] = clean
  }
  const look = text(raw.look, 40_000)
  if (!look.trim() && Object.keys(parts).length === 0) return null
  return { look, parts, summary: text(raw.summary, 500) }
}

/** True when two AI designs are the same (null = none). */
export function sameAiDesign(first: AiDesign | null | undefined, second: AiDesign | null | undefined): boolean {
  const key = (design: AiDesign | null | undefined) => (design ? JSON.stringify({ look: design.look, parts: design.parts }) : "")
  return key(first) === key(second)
}

/** The live pieces of a finished part, checked. */
function livePiece(value: unknown): LivePiece {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>
  const fragments: LivePiece["fragments"] = []
  for (const item of Array.isArray(raw.fragments) ? raw.fragments : []) {
    const fragment = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
    if (typeof fragment.key === "string" && fragment.key.length <= 200 && typeof fragment.html === "string") {
      fragments.push({ key: fragment.key, html: fragment.html.slice(0, MAX_PIECE) })
    }
  }
  return { style: text(raw.style, MAX_PIECE), script: text(raw.script, MAX_PIECE), fragments }
}

/** Read one stream frame (its event name and JSON payload) into an event, or null. */
export function readDesignerEvent(name: string, payload: unknown): DesignerEvent | null {
  const raw = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>
  if (name === "narration") {
    const line = text(raw.text, 300)
    return line ? { event: "narration", text: line } : null
  }
  if (name === "plan") {
    const parts = (Array.isArray(raw.parts) ? raw.parts : []).map(partKey).filter((key): key is string => key !== null)
    const rawNames = (raw.names && typeof raw.names === "object" ? raw.names : {}) as Record<string, unknown>
    const names: Record<string, string> = {}
    for (const key of parts) names[key] = text(rawNames[key], 60) || key
    return { event: "plan", parts, names }
  }
  if (name === "look") return { event: "look", style: text(raw.style, 40_000) }
  if (name === "part_started" || name === "part_done" || name === "part_failed") {
    const key = partKey(raw.part)
    if (!key) return null
    const partName = text(raw.name, 60) || key
    if (name === "part_started") return { event: "part_started", part: key, name: partName }
    if (name === "part_failed") {
      return { event: "part_failed", part: key, name: partName, reason: text(raw.reason, 300) || "It didn't pass the checks." }
    }
    return { event: "part_done", part: key, name: partName, note: text(raw.note, 300), live: livePiece(raw.live) }
  }
  if (name === "done") {
    return {
      event: "done", aiDesign: cleanAiDesign(raw.ai_design), summary: text(raw.summary, 300),
      notes: (Array.isArray(raw.notes) ? raw.notes : []).map((note) => text(note, 300)).filter(Boolean).slice(0, 12),
    }
  }
  if (name === "error") return { event: "error", message: text(raw.message, 300) || "The AI designer stopped. Try again." }
  if (name === "end") return { event: "end" }
  return null
}

/** A new run, before the first event. */
export function startRun(id: number, kind: DesignRun["kind"], request: string): DesignRun {
  return { id, kind, status: "running", request, narration: [], parts: [], summary: "", notes: [], error: "", result: null }
}

/** One part of the checklist changed (added when it isn't there yet). */
function withPart(parts: RunPart[], part: string, name: string, change: Partial<RunPart>): RunPart[] {
  const found = parts.some((item) => item.part === part)
  const list = found ? parts : [...parts, { part, name, status: "waiting" as const, note: "" }]
  return list.map((item) => (item.part === part ? { ...item, ...change } : item))
}

/** The run after one event (a finished run doesn't change any more). */
export function applyDesignerEvent(run: DesignRun, event: DesignerEvent): DesignRun {
  if (run.status !== "running") return run
  switch (event.event) {
    case "narration":
      return { ...run, narration: [...run.narration, event.text].slice(-MAX_NARRATION) }
    case "plan":
      return { ...run, parts: event.parts.map((part) => ({ part, name: event.names[part] ?? part, status: "waiting", note: "" })) }
    case "part_started":
      return { ...run, parts: withPart(run.parts, event.part, event.name, { status: "working" }) }
    case "part_done":
      return { ...run, parts: withPart(run.parts, event.part, event.name, { status: "done", note: event.note }) }
    case "part_failed":
      return { ...run, parts: withPart(run.parts, event.part, event.name, { status: "failed", note: event.reason }) }
    case "done":
      return { ...run, status: event.aiDesign ? "done" : "failed", result: event.aiDesign, summary: event.summary,
        notes: event.notes, error: event.aiDesign ? "" : "The AI designer didn't return a design. Try again." }
    case "error":
      return { ...run, status: "failed", error: event.message }
    default:
      return run
  }
}

/** The parts still being designed (they pulse on the website). */
export function pendingParts(run: DesignRun | null): string[] {
  if (!run || run.status !== "running") return []
  return run.parts.filter((part) => part.status === "waiting" || part.status === "working").map((part) => part.part)
}

/** "4 of 12 parts" for the run card. */
export function runProgressText(run: DesignRun): string {
  const total = run.parts.length
  if (total === 0) return ""
  const finished = run.parts.filter((part) => part.status === "done" || part.status === "failed").length
  return `${finished} of ${total} part${total === 1 ? "" : "s"}`
}
