/**
 * Create Design: the section's own text, shown while no template is chosen,
 * and what a click on a template card does.
 *
 * Pure functions, so they run under plain node (see sectionText.test.ts).
 */

import type { SectionBlocks } from "./api/sectionBlocks.ts"

/**
 * What a click on a template card does.
 *
 * - "preview":      show that template (it is not the one on screen)
 * - "stop_preview": it was only being looked at: go back to the chosen
 *                   template, or to the section's text when none is chosen
 * - "unselect":     it is the chosen template and it is on screen: clear the
 *                   choice, so the section's text shows again
 */
export type CardClickAction = "preview" | "stop_preview" | "unselect"

/**
 * Decide what clicking a card does.
 *
 * Only the card ON SCREEN toggles off. Clicking the chosen card while another
 * one is being looked at just shows the chosen one again, so comparing two
 * templates never clears a choice by accident.
 *
 * @param clickedKey  the card that was clicked
 * @param onScreenKey the template drawn on the right now (null = the text)
 * @param chosenKey   the saved choice for this page (null = none)
 * @returns what to do
 */
export function cardClickAction(
  clickedKey: string,
  onScreenKey: string | null,
  chosenKey: string | null,
): CardClickAction {
  if (clickedKey !== onScreenKey) return "preview"
  if (clickedKey === chosenKey) return "unselect"
  return "stop_preview"
}

/**
 * The tooltip of a card, so the click-again toggle can be found.
 *
 * @returns the tooltip, or undefined for a card that is not on screen
 */
export function cardClickHint(
  key: string,
  onScreenKey: string | null,
  chosenKey: string | null,
): string | undefined {
  if (key !== onScreenKey) return undefined
  if (key === chosenKey) return "Selected. Click again to unselect it and see the section's text."
  if (chosenKey) return "Click again to go back to the chosen template."
  return "Click again to go back to the section's text."
}

/** True when a string holds something other than spaces. */
function hasWords(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0
}

/** How many items of each kind the section holds (empty ones are not counted). */
export interface SectionTextCounts {
  headings: number
  paragraphs: number
  figures: number
  quotes: number
  tables: number
  people: number
}

/**
 * Count the section's content, skipping blank entries.
 *
 * Tolerates old or partial extractions: any list may be missing.
 */
export function countSectionText(blocks: Partial<SectionBlocks> | null | undefined): SectionTextCounts {
  const counts: SectionTextCounts = {
    headings: 0, paragraphs: 0, figures: 0, quotes: 0, tables: 0, people: 0,
  }
  for (const block of blocks?.narrative_blocks ?? []) {
    if (!hasWords(block?.text)) continue
    if (block.kind === "heading") counts.headings += 1
    else counts.paragraphs += 1
  }
  for (const figure of blocks?.numeric_data ?? []) {
    if (hasWords(figure?.label) || hasWords(figure?.value_current)) counts.figures += 1
  }
  for (const quote of blocks?.pull_quotes ?? []) {
    if (hasWords(quote?.text)) counts.quotes += 1
  }
  for (const table of blocks?.tables ?? []) {
    if ((table?.rows ?? []).length > 0 || (table?.columns ?? []).length > 0) counts.tables += 1
  }
  for (const person of blocks?.profiles ?? []) {
    if (hasWords(person?.name)) counts.people += 1
  }
  return counts
}

/** True when the section has anything at all to show. */
export function hasSectionText(blocks: Partial<SectionBlocks> | null | undefined): boolean {
  const counts = countSectionText(blocks)
  return Object.values(counts).some((count) => count > 0)
}

/** "1 paragraph" / "3 paragraphs". */
function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * One line saying what the section holds, e.g. "12 paragraphs · 4 figures · 1 quote".
 *
 * @returns the line, or "" when the section is empty
 */
export function sectionTextSummary(blocks: Partial<SectionBlocks> | null | undefined): string {
  const counts = countSectionText(blocks)
  const parts: string[] = []
  if (counts.headings) parts.push(plural(counts.headings, "subheading", "subheadings"))
  if (counts.paragraphs) parts.push(plural(counts.paragraphs, "paragraph", "paragraphs"))
  if (counts.figures) parts.push(plural(counts.figures, "figure", "figures"))
  if (counts.quotes) parts.push(plural(counts.quotes, "quote", "quotes"))
  if (counts.tables) parts.push(plural(counts.tables, "table", "tables"))
  if (counts.people) parts.push(plural(counts.people, "person", "people"))
  return parts.join(" · ")
}
