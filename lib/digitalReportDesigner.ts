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
 * Fixes after the first real run (no lost work, continue): .claude/plans/digital-report-ai-designer-fixes.md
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
  | { event: "plan"; parts: string[]; names: Record<string, string>; brief: string }
  | { event: "look"; style: string; lookCss: string }
  | { event: "part_started"; part: string; name: string }
  | { event: "part_done"; part: string; name: string; note: string; live: LivePiece; piece: AiDesignPiece }
  | { event: "part_failed"; part: string; name: string; reason: string }
  | { event: "done"; aiDesign: AiDesign | null; summary: string; notes: string[]; pending: string[] }
  /** lost: the connection dropped (the server may still have been working). */
  | { event: "error"; message: string; lost?: boolean }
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
  /** continue: finish the parts an earlier run left (no new direction). */
  kind: "design" | "change" | "continue"
  /** partial: it stopped early, what was finished is kept (Finish the rest designs the others). */
  status: "running" | "done" | "partial" | "failed" | "stopped"
  /** The PM's request ("" = design my website). */
  request: string
  narration: string[]
  parts: RunPart[]
  summary: string
  notes: string[]
  error: string
  /** The finished design (when done, or what was kept when partial). */
  result: AiDesign | null
  /** What landed so far, to keep if the run stops early. */
  brief: string
  /** The new shared look (null: this run didn't change it). */
  lookCss: string | null
  pieces: Record<string, AiDesignPiece>
  /** Parts not finished (from the server's done, or worked out when it stopped early). */
  pending: string[]
  /** How many times it picked up again after the connection dropped. */
  resumed: number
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
  const brief = text(raw.brief, 2000)
  if (!look.trim() && Object.keys(parts).length === 0 && !brief.trim()) return null
  const pending = (Array.isArray(raw.pending) ? raw.pending : []).map(partKey).filter((key): key is string => key !== null)
  return { look, parts, summary: text(raw.summary, 500), brief, pending: Array.from(new Set(pending)).slice(0, 20) }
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
    return { event: "plan", parts, names, brief: text(raw.brief, 2000) }
  }
  if (name === "look") {
    const style = text(raw.style, 40_000)
    return { event: "look", style, lookCss: text(raw.look_css, 40_000) || style }
  }
  if (name === "part_started" || name === "part_done" || name === "part_failed") {
    const key = partKey(raw.part)
    if (!key) return null
    const partName = text(raw.name, 60) || key
    if (name === "part_started") return { event: "part_started", part: key, name: partName }
    if (name === "part_failed") {
      return { event: "part_failed", part: key, name: partName, reason: text(raw.reason, 300) || "It didn't pass the checks." }
    }
    return { event: "part_done", part: key, name: partName, note: text(raw.note, 300), live: livePiece(raw.live),
      piece: piece(raw.piece) }
  }
  if (name === "done") {
    return {
      event: "done", aiDesign: cleanAiDesign(raw.ai_design), summary: text(raw.summary, 300),
      notes: (Array.isArray(raw.notes) ? raw.notes : []).map((note) => text(note, 300)).filter(Boolean).slice(0, 12),
      pending: (Array.isArray(raw.pending) ? raw.pending : []).map(partKey).filter((key): key is string => key !== null),
    }
  }
  if (name === "error") return { event: "error", message: text(raw.message, 300) || "The AI designer stopped. Try again." }
  if (name === "end") return { event: "end" }
  return null
}

/** A new run, before the first event. */
export function startRun(id: number, kind: DesignRun["kind"], request: string): DesignRun {
  return { id, kind, status: "running", request, narration: [], parts: [], summary: "", notes: [], error: "", result: null,
    brief: "", lookCss: null, pieces: {}, pending: [], resumed: 0 }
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
    case "plan": {
      // A run that picked up again keeps the parts it already finished on its checklist.
      const kept = run.parts.filter((part) => part.status === "done" && !event.parts.includes(part.part))
      return { ...run, brief: event.brief || run.brief,
        parts: [...kept, ...event.parts.map((part) => ({ part, name: event.names[part] ?? part, status: "waiting" as const, note: "" }))] }
    }
    case "look":
      return { ...run, lookCss: event.lookCss }
    case "part_started":
      return { ...run, parts: withPart(run.parts, event.part, event.name, { status: "working" }) }
    case "part_done":
      return { ...run, pieces: { ...run.pieces, [event.part]: event.piece },
        parts: withPart(run.parts, event.part, event.name, { status: "done", note: event.note }) }
    case "part_failed":
      return { ...run, parts: withPart(run.parts, event.part, event.name, { status: "failed", note: event.reason }) }
    case "done":
      return { ...run, status: event.aiDesign ? "done" : "failed", result: event.aiDesign, summary: event.summary,
        notes: event.notes, pending: event.pending,
        error: event.aiDesign ? "" : "The AI designer didn't return a design. Try again." }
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

/**
 * The design made of what a run finished before it stopped early, on top of
 * the design before it: its look (when it got that far), every finished part,
 * and the parts it didn't finish as `pending`. Null when nothing landed.
 */
export function partialDesign(run: DesignRun, before: AiDesign | null): AiDesign | null {
  const finished = Object.keys(run.pieces)
  const brief = run.brief || before?.brief || ""
  if (!brief && finished.length === 0 && run.lookCss === null) return null
  const planned = run.parts.map((part) => part.part)
  const pending = Array.from(new Set([...planned, ...(before?.pending ?? [])])).filter((part) => !finished.includes(part))
  return {
    look: run.lookCss ?? before?.look ?? "",
    parts: { ...(before?.parts ?? {}), ...run.pieces },
    summary: before?.summary ?? "",
    brief,
    pending,
  }
}

/** Every part the designer writes, in the order a reader meets them (the server's PARTS). */
export const DESIGNER_PARTS = ["header", "cover", "home", "opener", "text", "figures", "quotes", "tables", "people",
  "next", "footer", "artwork"]

/**
 * The parts a design hasn't finished (Finish the rest designs these). A design
 * made since 2026-12-16 says so itself (`pending`, next to its `brief`); an
 * older one didn't, but it came from a first design of every part, so a part
 * it doesn't have is a part that didn't finish.
 */
export function unfinishedParts(design: AiDesign | null | undefined): string[] {
  if (!design) return []
  if (design.brief) return design.pending ?? []
  if (!design.look && Object.keys(design.parts).length === 0) return []
  return DESIGNER_PARTS.filter((part) => !(part in design.parts))
}

const CONTINUE_WORDS = /^\s*(?:please\s+|ok(?:ay)?[,\s]+|now\s+)?(?:continue|carry on|keep going|go on|resume|finish(?:\s+(?:it|up|them|the rest|off))?|try again|retry|do the rest)\b[\s.!]*(?:please)?[\s.!]*$/i

/** True for "continue", "please continue", "finish the rest", "try again"… (a short request to carry on). */
export function isContinueRequest(request: string): boolean {
  return request.length <= 60 && CONTINUE_WORDS.test(request)
}

/** "3 parts aren't finished yet…" for the run card ("" when all are). */
export function unfinishedText(count: number): string {
  if (count <= 0) return ""
  return count === 1 ? "1 part isn't finished yet: it keeps its current look for now."
    : `${count} parts aren't finished yet: they keep their current look for now.`
}
