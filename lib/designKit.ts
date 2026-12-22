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
