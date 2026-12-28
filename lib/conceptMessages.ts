/**
 * Concept-message rules shared by the screen that edits them and the read-only
 * Strategic Direction page. It lived on the editing screen alone until the viewer
 * needed the identical answer to "which one is primary" — two copies of that
 * rule would disagree the moment one of them was touched.
 */

import type { ConceptMessage } from "@/lib/api/pm"

/**
 * Which message is primary. Prefers the explicit `role` tag and falls back to
 * position, so this works both before and after the backend starts returning
 * the field — no second frontend change needed when it lands.
 *
 * Returns -1 for an empty list, so a caller comparing an index never matches.
 */
export const primaryIndexOf = (list: ConceptMessage[]): number => {
  const tagged = list.findIndex((m) => m.role === "primary")
  if (tagged >= 0) return tagged
  return list.length > 0 ? 0 : -1
}

/* ────────────────────────────────────────────────────────────────────────────
   3 areas x 3 concept messages (new cycles).

   Each message carries `area_index`. Since 2026-12-09 there is ONE primary
   message in the whole report, inside the primary area; every other message is
   "use this" (secondary) or "none". Old cycles have no
   area_index anywhere and keep the one-message-per-area position link — every
   caller checks isGrouped first. Mirrors app/utils/concept_groups.py.
──────────────────────────────────────────────────────────────────────────── */

export const MESSAGES_PER_AREA = 3

/** True when the messages use the 3-per-area shape. */
export const isGrouped = (list: ConceptMessage[]): boolean =>
  list.some((m) => typeof m.area_index === "number")

/**
 * True when 3-per-area messages exist but none is marked primary or used yet:
 * the kickoff went ahead before the client chose. Until then the report is
 * written from all of them, so a viewer must show all, not "none yet".
 */
export const noMessageChosen = (list: ConceptMessage[]): boolean =>
  isGrouped(list) && list.every((m) => (m.role ?? "none") === "none")

/**
 * True when the report is written from every message with the same weight, so a
 * viewer must list them all. On a batch report that lasts until Spark approves
 * the client's choices, even though those are saved when the client sends them.
 * Mirrors report_service.client_chose_messages on the backend.
 */
export const usesEveryMessage = (
  list: ConceptMessage[],
  isBatchReport: boolean,
  choicesApproved: boolean,
): boolean => {
  if (list.length === 0) return false
  if (isBatchReport && !choicesApproved) return true
  return noMessageChosen(list)
}

/** One area's messages, each with its position in the full list. */
export function messagesOfArea(
  list: ConceptMessage[],
  areaIndex: number,
): { message: ConceptMessage; position: number }[] {
  const out: { message: ConceptMessage; position: number }[] = []
  list.forEach((message, position) => {
    if (message.area_index === areaIndex) out.push({ message, position })
  })
  return out
}

/** Set one message's role. There is ONE primary message in the whole report
 *  (since 2026-12-09), so picking a new primary turns any other primary,
 *  in any area, into "use this" (secondary). */
export function setMessageRole(
  list: ConceptMessage[],
  position: number,
  role: "primary" | "secondary" | "none",
): ConceptMessage[] {
  return list.map((m, k) => {
    if (k === position) return { ...m, role }
    if (role === "primary" && m.role === "primary") {
      return { ...m, role: "secondary" }
    }
    return m
  })
}

/** Index of the primary area, or -1 when no area is primary. */
export function primaryAreaIndexOf(areas: { role?: string }[]): number {
  return areas.findIndex((area) => area.role === "primary")
}

/** After the primary area changes: a primary message that is no longer inside
 *  the primary area becomes "use this" (secondary), so the user picks a new
 *  one there. Returns the SAME list when nothing had to change, so callers can
 *  skip a save. */
export function demotePrimaryOutsideArea(
  list: ConceptMessage[],
  primaryAreaIndex: number,
): ConceptMessage[] {
  const needsChange = list.some(
    (m) => m.role === "primary" && m.area_index !== primaryAreaIndex,
  )
  if (!needsChange) return list
  return list.map((m) =>
    m.role === "primary" && m.area_index !== primaryAreaIndex
      ? { ...m, role: "secondary" as const }
      : m,
  )
}

/** Drop a removed area's messages and close the gap in area_index. */
export function removeAreaMessages(list: ConceptMessage[], areaIndex: number): ConceptMessage[] {
  return list
    .filter((m) => m.area_index !== areaIndex)
    .map((m) =>
      typeof m.area_index === "number" && m.area_index > areaIndex
        ? { ...m, area_index: m.area_index - 1 }
        : m,
    )
}

/** Three blank, unused messages for a newly added area. */
export function blankAreaMessages(areaIndex: number): ConceptMessage[] {
  return Array.from({ length: MESSAGES_PER_AREA }, () => ({
    title: "",
    description: "",
    area_index: areaIndex,
    role: "none" as const,
  }))
}

/** What is wrong with the primary concept message pick, or null when fine.
 *  The rule: one primary area, and exactly one primary message inside it.
 *  Everything else is optional. Mirrors the server's
 *  app/utils/concept_groups.py primary_message_problem (same sentences). */
export function primaryMessageProblem(
  areas: { slogan: string; role?: string }[],
  list: ConceptMessage[],
): string | null {
  const leadArea = primaryAreaIndexOf(areas)
  if (leadArea < 0) return "Mark one area of focus as Primary first."
  const primaries = list.filter((m) => m.role === "primary")
  if (primaries.length > 1) {
    return "Only one concept message can be Primary — keep the one in your Primary area of focus."
  }
  if (primaries.length === 0 || primaries[0].area_index !== leadArea) {
    const name = areas[leadArea].slogan?.trim() || `Area ${leadArea + 1}`
    return `Pick the Primary concept message inside your Primary area of focus: ${name}.`
  }
  return null
}

/** A used message with no title or text. Unused ("none") ones may stay blank. */
export const hasBlankUsedMessage = (list: ConceptMessage[]): boolean =>
  list.some(
    (m) =>
      (m.role ?? "secondary") !== "none" &&
      (!m.title?.trim() || !m.description?.trim()),
  )
