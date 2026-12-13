/**
 * Create Design "Apply to all": one section's custom design copied to other
 * sections and fitted to each by AI (a refine agent and a judge) on the server.
 *
 * The pure parts of the screen: which sections the popup offers and ticks,
 * how long it will roughly take, and what the banner and the toasts say.
 * Pure, so they run under plain node (see applyToAll.test.ts).
 *
 * Plan: Centriton/.claude/plans/custom-template-apply-to-all.md
 */

import type { ApplyAllStatus, ApplyState, DesignSection } from "./api/createDesign.ts"
import type { SectionBlocks } from "./api/sectionBlocks.ts"

/** How many sections the server fits at once (custom_apply_parallel). */
export const SECTIONS_AT_ONCE = 4
/** Rough minutes one section takes: a refine, a print and a judge, once or twice. */
const MINUTES_PER_SECTION = { low: 2, high: 4 }

// --- which sections start unticked --------------------------------------------

/**
 * Words that mark a financial section in its code or title. Matched as whole
 * words on a lower-cased "code title" line with _ and - read as spaces.
 *
 * Deliberately NOT the single word "statement": chairman_statement and "CEO
 * statement" are prose and must stay ticked. "statements" (plural) and
 * "statement of" are the financial ones ("financial statements", "statement
 * of cash flows").
 */
const FINANCIAL_PHRASES = [
  "financial", "financials", "statements", "statement of", "notes to", "notes statements",
  "auditor", "auditors", "audit report", "balance sheet", "cash flow", "cash flows",
  "income statement", "comprehensive income", "profit or loss", "changes in equity",
  "shareholders equity", "shareholder s equity", "zakat", "sukuk", "five year", "5 year",
]

/** The same idea in Arabic titles (matched as plain text: Arabic has no case). */
const FINANCIAL_ARABIC = ["مالية", "المالية", "القوائم", "المراجع", "مراجع الحسابات",
  "التدفقات النقدية", "قائمة الدخل", "حقوق الملكية", "زكاة", "الزكاة", "صكوك"]

/** "code title" in lower case, with _ - ' and other punctuation read as spaces. */
function wordsOf(code: string, title: string): string {
  return ` ${`${code} ${title}`.toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, " ").trim()} `
}

/** Whether the section's code or title says it is financial. */
export function hasFinancialName(code: string, title: string): boolean {
  const words = wordsOf(code ?? "", title ?? "")
  if (FINANCIAL_PHRASES.some((phrase) => words.includes(` ${phrase} `))) return true
  return FINANCIAL_ARABIC.some((word) => words.includes(word))
}

/** The text of a table's cells, joined (for comparing with the prose). */
function tableText(table: { columns?: unknown[]; rows?: unknown[] }): string {
  const cells: string[] = []
  for (const column of table.columns ?? []) cells.push(String(column ?? ""))
  for (const row of table.rows ?? []) {
    if (Array.isArray(row)) for (const cell of row) cells.push(String(cell ?? ""))
    else if (row && typeof row === "object") for (const cell of Object.values(row)) cells.push(String(cell ?? ""))
  }
  return cells.join(" ")
}

/**
 * Whether a section is mostly tables: it has a printable table, and either
 * at most two paragraphs of prose or more table text than prose. Such a
 * section is usually a financial schedule, where a prose design fits badly.
 */
export function isMostlyTables(blocks: SectionBlocks | null | undefined): boolean {
  const tables = (blocks?.tables ?? []).filter(
    (t) => t && Array.isArray(t.columns) && t.columns.length > 0 && Array.isArray(t.rows) && t.rows.length > 0,
  )
  if (tables.length === 0) return false
  const paragraphs = (blocks?.narrative_blocks ?? []).filter(
    (p) => p && p.kind !== "heading" && typeof p.text === "string" && p.text.trim(),
  )
  if (paragraphs.length <= 2) return true
  const prose = paragraphs.reduce((total, p) => total + p.text.trim().length, 0)
  const tableChars = tables.reduce((total, t) => total + tableText(t).length, 0)
  return tableChars > prose
}

/** Whether a section looks financial: by its name, or by being mostly tables. */
export function isFinancialSection(section: Pick<DesignSection, "section_code" | "title" | "design">): boolean {
  if (hasFinancialName(section.section_code, section.title)) return true
  return isMostlyTables(section.design?.units?.[0]?.blocks)
}

// --- the popup's rows -------------------------------------------------------------

/** Why a section can't take the design, in plain words, or null when it can. */
export function targetProblem(section: DesignSection): string | null {
  if (!section.eligible) return "Can't have a page design"
  if (!section.extracted) return "Not prepared for design yet — open it once first"
  if (section.stale) return "Its text changed — re-extract it first"
  if (!section.design?.units?.length) return "No page to design"
  return null
}

/** One row of the popup. */
export interface ApplyCandidate {
  code: string
  title: string
  /** Why it can't be ticked, or null. */
  problem: string | null
  financial: boolean
  /** Ticked when the popup opens: usable and not financial. */
  ticked: boolean
}

/**
 * The sections the popup lists, in report order: every section except the
 * one the design comes from and the report's own pages (cover, contents),
 * which `skip` says are report-generated.
 */
export function applyCandidates(
  sections: DesignSection[],
  sourceCode: string,
  skip: (section: DesignSection) => boolean = () => false,
): ApplyCandidate[] {
  return [...sections]
    .filter((s) => s.section_code !== sourceCode && !skip(s))
    .sort((a, b) => a.order - b.order)
    .map((s) => {
      const problem = targetProblem(s)
      const financial = isFinancialSection(s)
      return { code: s.section_code, title: s.title || s.section_code, problem, financial,
        ticked: !problem && !financial }
    })
}

/** The codes ticked in a {code: ticked} map, in the candidates' order. */
export function tickedCodes(candidates: ApplyCandidate[], ticks: Record<string, boolean>): string[] {
  return candidates.filter((c) => !c.problem && ticks[c.code]).map((c) => c.code)
}

// --- time -----------------------------------------------------------------------

/** "about 2–4 minutes" for this many sections, fitted SECTIONS_AT_ONCE at a time. */
export function estimateText(count: number): string {
  if (count <= 0) return ""
  const rounds = Math.ceil(count / SECTIONS_AT_ONCE)
  return `about ${rounds * MINUTES_PER_SECTION.low}–${rounds * MINUTES_PER_SECTION.high} minutes`
}

// --- the run, as the screen tells it ----------------------------------------------

/** Whether the latest run is still going. */
export function isRunning(status: ApplyAllStatus | null | undefined): boolean {
  return status?.status === "running"
}

/** A section's state in the latest run, or null when it is not part of it. */
export function sectionApplyState(status: ApplyAllStatus | null | undefined, code: string): ApplyState | null {
  return status?.sections?.[code]?.state ?? null
}

/** Whether the run has yet to finish this section (so it must not be edited meanwhile). */
export function isBeingFitted(state: ApplyState | null | undefined): boolean {
  return state === "waiting" || state === "working"
}

/** How many sections of the run are finished (whatever the outcome, undone ones too). */
export function finishedCount(status: ApplyAllStatus): number {
  const counts = status.counts
  if (!counts) return 0
  return (counts.done ?? 0) + (counts.needs_look ?? 0) + (counts.failed ?? 0) +
    (counts.stopped ?? 0) + (counts.undone ?? 0)
}

/** "1 section" / "3 sections". */
function sections(count: number): string {
  return `${count} section${count === 1 ? "" : "s"}`
}

/** The banner's main line while running. */
export function runningText(status: ApplyAllStatus): string {
  const counts = status.counts ?? {}
  const changed = (counts.done ?? 0) + (counts.needs_look ?? 0)
  const left = (counts.waiting ?? 0) + (counts.working ?? 0)
  const source = status.source_title ? `the design from “${status.source_title}”` : "the design"
  const parts = [`${changed} done`]
  if (counts.needs_look) parts.push(`${counts.needs_look} need${counts.needs_look === 1 ? "s" : ""} a look`)
  if (counts.failed) parts.push(`${counts.failed} not changed`)
  if (status.stop_requested) {
    return counts.working
      ? `Stopping: finishing the ${sections(counts.working)} already being fitted.`
      : "Stopping: no new sections will start."
  }
  return `Fitting ${source} to ${sections(status.total ?? 0)} — ${parts.join(", ")}, ${left} to go.`
}

/** The banner's / toast's line once the run is over. */
export function finishedText(status: ApplyAllStatus): string {
  const counts = status.counts ?? {}
  const changed = (counts.done ?? 0) + (counts.needs_look ?? 0)
  const total = status.total ?? 0
  const lead = status.status === "stopped"
    ? `Stopped: ${changed} of ${sections(total)} got the design.`
    : changed === total
      ? `Design applied to all ${sections(total)}.`
      : `Design applied to ${changed} of ${sections(total)}.`
  const extra: string[] = []
  if (counts.needs_look) extra.push(`${counts.needs_look} need${counts.needs_look === 1 ? "s" : ""} a look`)
  if (counts.failed) extra.push(`${counts.failed} kept ${counts.failed === 1 ? "its" : "their"} old page`)
  if (counts.undone) extra.push(`${counts.undone} undone`)
  return extra.length ? `${lead} ${extra.join(", ")}.` : lead
}

/** The rail badge for a section's state, or null for none. */
export function badgeText(state: ApplyState | null | undefined): string | null {
  switch (state) {
    case "waiting": return "Waiting"
    case "working": return "Fitting…"
    case "done": return "Fitted"
    case "needs_look": return "Needs a look"
    case "failed": return "Not changed"
    default: return null
  }
}

/** What Undo all says when some sections were left alone. */
export function undoText(restored: number, skipped: { section_code: string; reason: string }[],
  titles: Record<string, string>): string {
  const lead = restored === 0 ? "Nothing to undo." : `Undone on ${sections(restored)}.`
  if (!skipped.length) return lead
  const names = skipped.slice(0, 3).map((s) => titles[s.section_code] ?? s.section_code)
  const more = skipped.length > 3 ? ` and ${skipped.length - 3} more` : ""
  return `${lead} Left as they are (changed after): ${names.join(", ")}${more}.`
}

/** The tooltip on the Apply to all button. */
export const APPLY_TO_ALL_HINT =
  "Use this design on other sections. Each section you tick gets a copy, then AI fits it to " +
  "that section's content (sizes, spacing, room for every figure) so nothing spills over or " +
  "leaves big gaps. Takes about 10–20 minutes for a whole report; you can keep working."
