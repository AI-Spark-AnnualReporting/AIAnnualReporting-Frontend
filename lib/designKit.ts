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
