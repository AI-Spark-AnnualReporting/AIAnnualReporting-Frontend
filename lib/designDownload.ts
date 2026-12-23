/**
 * Is the Create Design ready to download as a draft — and if not, what is left?
 *
 * The draft is a PDF/IDML of the report as designed, to share and talk about.
 * A section with no template, a design made from text that has since changed,
 * or a missing cover/contents design would all print as plain pages, so the
 * draft would not show what the PM designed. Every such item is listed at once,
 * so the PM can work through them, rather than meeting them one at a time.
 *
 * Judged in the report's saved orientation — the one on screen, and the one the
 * export prints. Kept free of React and the API client so it can be checked with
 * plain node (lib/designDownload.test.ts).
 */

import { pickedKey, type Orientation, type UnitPicks } from "./orientation.ts"
import { isReportGeneratedSection } from "./section-filters.ts"

/** Why one item stops the download. */
export type DesignGapReason =
  | "no_cover"
  | "no_contents"
  | "no_template"
  | "not_extracted"
  | "changed"
  | "failed"

export interface DesignGap {
  /** Where clicking the item goes. */
  target: { kind: "cover" } | { kind: "toc" } | { kind: "section"; code: string; unit: number }
  /** What the item is called on screen. */
  label: string
  reason: DesignGapReason
}

/** What the screen says for each reason, short enough for one menu row. */
export const GAP_REASON_TEXT: Record<DesignGapReason, string> = {
  no_cover: "No design chosen",
  no_contents: "No design chosen",
  no_template: "No template chosen",
  not_extracted: "Not prepared yet",
  changed: "Text changed — re-extract",
  failed: "Preparing failed — retry",
}

/** The parts of a Create Design section this check reads. */
export interface DownloadSection {
  section_code: string
  title: string
  order: number
  eligible: boolean
  extracted: boolean
  stale: boolean
  design: { units: readonly (UnitPicks & { index?: number })[] } | null
}

/**
 * Everything that stops the draft download, in the order the rail shows it:
 * cover, contents page, then each section.
 *
 * @param sections the Create Design sections
 * @param cover the cover design in use in this orientation (null = not chosen)
 * @param toc the contents design in use in this orientation (null = not chosen)
 * @param orientation the report's saved orientation
 * @param failed section codes whose preparing failed on this screen, with the error
 * @returns the gaps; empty when the draft can be downloaded
 */
export function designDownloadGaps(
  sections: readonly DownloadSection[],
  cover: string | null | undefined,
  toc: string | null | undefined,
  orientation: Orientation,
  failed: Readonly<Record<string, string>> = {},
): DesignGap[] {
  const gaps: DesignGap[] = []
  if (!cover) gaps.push({ target: { kind: "cover" }, label: "Cover", reason: "no_cover" })
  if (!toc) gaps.push({ target: { kind: "toc" }, label: "Contents page", reason: "no_contents" })

  const ordered = [...sections]
    .filter((s) => !isReportGeneratedSection(s))
    .sort((a, b) => a.order - b.order)
  for (const section of ordered) {
    // "Not laid out" sections (e.g. attached documents) print as they are and
    // have nothing to pick, so they never stop the download.
    if (!section.eligible) continue
    const reason = sectionGap(section, orientation, failed)
    if (!reason) continue
    const firstUnit = section.design?.units?.[0]
    gaps.push({
      target: { kind: "section", code: section.section_code, unit: firstUnit?.index ?? 1 },
      label: section.title,
      reason,
    })
  }
  return gaps
}

/** Why one section is not ready, or null when it is. */
function sectionGap(
  section: DownloadSection,
  orientation: Orientation,
  failed: Readonly<Record<string, string>>,
): DesignGapReason | null {
  if (failed[section.section_code]) return "failed"
  if (!section.extracted) return "not_extracted"
  // The export refuses a design made from older text and prints the plain
  // page instead, so a changed section is not designed as far as the PDF goes.
  if (section.stale) return "changed"
  const units = section.design?.units ?? []
  if (units.length === 0) return "not_extracted"
  if (units.some((unit) => !pickedKey(unit, orientation))) return "no_template"
  return null
}

/** "1 item" / "3 items". */
export function gapCountText(count: number): string {
  return count === 1 ? "1 item" : `${count} items`
}

/**
 * The file name to save a draft under: the server's name with "_Draft" before
 * the extension, so a draft passed around is never mistaken for the final file.
 * A signed-off report keeps the server's name.
 */
export function draftFilename(filename: string, approved: boolean): string {
  if (approved) return filename
  const dot = filename.lastIndexOf(".")
  if (dot <= 0) return `${filename}_Draft`
  return `${filename.slice(0, dot)}_Draft${filename.slice(dot)}`
}
