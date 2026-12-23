/**
 * Pure helpers for the Design kit (slice B1): file checks, words for states,
 * and what the Dynamic-Island view shows. No React here, so it is easy to test.
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

export const MAX_BRAND_BYTES = 50 * 1024 * 1024

/** Why a chosen file can't be uploaded, in plain words; null when it's fine. */
export function brandFileProblem(file: { name: string; size: number; type?: string }): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf")) return "The brand guideline must be a PDF file."
  if (file.size === 0) return "That file is empty. Choose the brand guideline PDF again."
  if (file.size > MAX_BRAND_BYTES) return "That file is larger than 50 MB. Upload a smaller or compressed PDF."
  return null
}

/** The short line under "Brand guideline" in the kit. */
export function brandStateLine(state: string, summary?: string | null, error?: string | null): string {
  switch (state) {
    case "uploaded":
      return "Uploaded — starting to read"
    case "reading":
      return "Reading your brand guideline…"
    case "ready":
      return summary || "Ready"
    case "failed":
      return error || "Couldn't read it"
    default:
      return "Needed — click to upload"
  }
}

/** True while the server is still working on the book (keep checking; never time out). */
export function isWorking(state: string | undefined): boolean {
  return state === "uploaded" || state === "reading"
}

export interface IslandProgress {
  done: number
  total: number
}

/** The latest "read X of Y" numbers from the events, if any. */
export function latestProgress(events: { kind: string; data: Record<string, unknown> }[]): IslandProgress | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const { kind, data } = events[i]
    const done = Number(data?.done)
    const total = Number(data?.total)
    if ((kind === "progress" || kind === "status") && total > 0 && Number.isFinite(done)) {
      return { done, total }
    }
  }
  return null
}

/** The most recent discoveries, newest first, for the island's list. */
export function recentFinds<T extends { kind: string }>(events: T[], limit = 4): T[] {
  const finds = events.filter((e) => e.kind === "found")
  return finds.slice(-limit).reverse()
}

/** "#00a3e0" / "00A3E0" → "#00A3E0"; null if it isn't a 6-digit hex code. */
export function normaliseHex(input: string): string | null {
  const text = input.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(text)) return null
  return "#" + text.toUpperCase()
}

/** Black or white text, whichever reads better on a swatch. */
export function inkOn(hex: string | undefined): "#000000" | "#FFFFFF" {
  const h = normaliseHex(hex || "")
  if (!h) return "#000000"
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.55 ? "#000000" : "#FFFFFF"
}

/** The colour family of a kit item in the collapsed island. */
export function kitDotTone(state: string | undefined): "missing" | "working" | "ready" | "failed" {
  if (state === "ready") return "ready"
  if (state === "failed") return "failed"
  if (isWorking(state)) return "working"
  return "missing"
}

export type IslandStage = "starting" | "reading" | "pictures" | "merging"

export interface IslandState {
  stage: IslandStage
  done: number
  total: number
  /** When the current stage began (ISO), for the live timer. */
  since: string | null
}

/** Which step the read is on, from its events — so every step can show its own movement. */
export function islandState(
  events: { kind: string; content: string; data: Record<string, unknown>; created_at?: string }[],
): IslandState {
  let state: IslandState = { stage: "starting", done: 0, total: 0, since: null }
  for (const e of events) {
    if (e.kind === "error") continue
    const done = Number(e.data?.done)
    const total = Number(e.data?.total)
    const numbers = total > 0 && Number.isFinite(done) ? { done, total } : { done: state.done, total: state.total }
    if (e.kind === "status" && e.content.startsWith("Putting it all together")) {
      state = { stage: "merging", ...numbers, since: e.created_at ?? null }
    } else if (e.kind === "status" && e.content.startsWith("Cutting out")) {
      state = { stage: "pictures", done: 0, total: numbers.total, since: e.created_at ?? null }
    } else if (e.kind === "progress" && e.data?.stage === "pictures") {
      state = { stage: "pictures", ...numbers, since: state.since }
    } else if (e.kind === "progress" || e.kind === "status") {
      if (state.stage === "starting" || state.stage === "reading") {
        state = { stage: total > 0 ? "reading" : state.stage, ...numbers, since: state.since ?? e.created_at ?? null }
      }
    }
  }
  return state
}

/** "1:05" for a number of seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

type IslandEvent = { kind: string; content: string; data: Record<string, unknown>; created_at?: string }

export interface IslandTallies {
  /** Distinct colour codes seen so far, in the order they were found. */
  colours: string[]
  /** Distinct typeface families seen so far. */
  typefaces: string[]
  /** How many pages show the logo. */
  logoPages: number
  /** How many pages hold an icon set. */
  iconSets: number
  /** Distinct named brand elements (shapes, patterns, devices). */
  elements: string[]
}

/** What the read has found so far, counted from its "found" events (no duplicates). */
export function islandTallies(events: IslandEvent[]): IslandTallies {
  const colours: string[] = []
  const typefaces: string[] = []
  const elements: string[] = []
  let logoPages = 0
  let iconSets = 0
  for (const e of events) {
    if (e.kind !== "found") continue
    const what = e.data?.what
    if (what === "colours" && Array.isArray(e.data.hex)) {
      for (const raw of e.data.hex as unknown[]) {
        const hex = normaliseHex(String(raw))
        if (hex && !colours.includes(hex)) colours.push(hex)
      }
    } else if (what === "typeface") {
      const family = String(e.data.family ?? "").trim()
      if (family && !typefaces.some((f) => f.toLowerCase() === family.toLowerCase())) typefaces.push(family)
    } else if (what === "logo") {
      logoPages += 1
    } else if (what === "icons") {
      iconSets += 1
    } else if (what === "device") {
      const name = String(e.data.name ?? "").trim()
      if (name && !elements.some((n) => n.toLowerCase() === name.toLowerCase())) elements.push(name)
    }
  }
  return { colours, typefaces, logoPages, iconSets, elements }
}

/** When the read began: its first event's time (ISO), or null. */
export function readStartedAt(events: IslandEvent[]): string | null {
  for (const e of events) if (e.created_at) return e.created_at
  return null
}

/**
 * Seconds left on the pages, from how fast the last stretch of pages went.
 * Null until there is enough to judge (10+ pages over 10+ seconds), so the
 * screen never shows a wild first guess. Display only — never a time limit.
 */
export function pagesSecondsLeft(events: IslandEvent[]): number | null {
  const reads = events.filter(
    (e) => e.kind === "progress" && !e.data?.stage && e.created_at && Number(e.data?.total) > 0,
  )
  if (reads.length < 2) return null
  const window = reads.slice(-30)
  const first = window[0]
  const last = window[window.length - 1]
  const pages = Number(last.data.done) - Number(first.data.done)
  const seconds = (new Date(last.created_at!).getTime() - new Date(first.created_at!).getTime()) / 1000
  if (pages < 10 || seconds < 10) return null
  const left = Number(last.data.total) - Number(last.data.done)
  return Math.max(0, left / (pages / seconds))
}

/** "under a minute" / "about 3 min" for a time-left estimate. */
export function timeLeftWords(seconds: number): string {
  if (seconds < 60) return "under a minute"
  return `about ${Math.round(seconds / 60)} min`
}

/** The newest line worth showing in the island's header: never an old error while the read runs. */
export function islandHeadline(events: IslandEvent[]): string {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].kind !== "error") return events[i].content
  }
  return "Starting to read…"
}

/** The Brand board's logo groups, in the order shown. */
const LOGO_GROUPS: { key: string; title: string; hint: string }[] = [
  { key: "main", title: "Main logo", hint: "The company's own logo, in every version" },
  { key: "division", title: "Division or product", hint: "Carries the company's name for a unit, product or partnership" },
  { key: "related", title: "Related company", hint: "Subsidiaries, joint ventures and brands with their own logo" },
  { key: "ownership", title: "Ownership line", hint: "Text that shows a relationship to the company" },
]
const OTHER_LOGOS = { key: "other", title: "Other logos", hint: "The book doesn't say what these are" }

export interface LogoGroupView<T> {
  key: string
  title: string
  hint: string
  logos: T[]
}

/**
 * Logos sorted into their groups, main first, empty groups left out. A logo with
 * no flag, or one we don't know, goes under "Other logos". Returns no groups at
 * all when nothing is flagged (a book read before flags), so the board can show
 * one plain list.
 */
export function groupLogos<T extends { group?: string }>(logos: T[] | undefined): LogoGroupView<T>[] {
  const all = logos ?? []
  const known = LOGO_GROUPS.map((group) => ({ ...group, logos: all.filter((logo) => logo.group === group.key) }))
    .filter((group) => group.logos.length > 0)
  if (known.length === 0) return []
  const others = all.filter((logo) => !LOGO_GROUPS.some((group) => group.key === logo.group))
  return others.length > 0 ? [...known, { ...OTHER_LOGOS, logos: others }] : known
}

/**
 * The picture to show for a cut-out: its small version, else the original. The
 * original vector can carry its whole page (hundreds of KB), so dozens of them
 * make the screen stutter.
 */
export function pictureUrl(
  board: { urls: Record<string, string>; thumbs?: Record<string, string> } | undefined, path: string | null | undefined,
): string | undefined {
  if (!board || !path) return undefined
  return board.thumbs?.[path] ?? board.urls[path]
}
