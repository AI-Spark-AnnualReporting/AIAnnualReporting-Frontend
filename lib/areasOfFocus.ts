/**
 * Areas-of-focus shape + the selection rule, kept free of any import so it can
 * be exercised directly (`node lib/areasOfFocus.test.ts`). Re-exported from
 * lib/api/pm.ts — import from there, not from here.
 */

export type AreaRole = "primary" | "secondary" | "none"

export interface AreaOfFocus {
  slogan: string
  sub_slogans: string[]
  summary?: string
  role: AreaRole
}

/** 1 since 2026-12-09: only the primary area is required, the rest are optional. */
export const MIN_SELECTED_AREAS = 1
export const MAX_SELECTED_AREAS = 5

/** How many areas may sit on the page at all — a separate rule from how many
 *  are MARKED USED (MIN/MAX_SELECTED_AREAS).
 *
 *  2 to 5, for every role. The maximum used to be 8, to leave room beside the
 *  5 that generation writes; it was brought down to 5 deliberately, so every
 *  cycle now starts full and adding an area means removing one first.
 *
 *  The server enforces both bounds in save_brief (app/schemas/brief.py
 *  MIN/MAX_AREAS_ON_PAGE), so these only keep the buttons honest. */
export const MIN_AREAS_ON_PAGE = 2
/** 3 since 2026-11-09 (3 areas x 3 concept messages). Older cycles that hold
 *  more still display and save; they just can't grow. */
export const MAX_AREAS_ON_PAGE = 3
/** Cycles from before the 3-area rule (one concept message per area, no
 *  area_index) keep the old cap. Mirrors brief_generation_service.max_areas_for. */
export const LEGACY_MAX_AREAS_ON_PAGE = 5

/** The area cap for a cycle. Old if it already holds old-shape messages or
 *  more than 3 areas (an empty message list alone proves nothing). The server
 *  makes the final call (brief_generation_service.max_areas_for). */
export function maxAreasFor(
  messages: readonly { area_index?: number | null }[],
  areaCount: number,
): number {
  const oldMessages =
    messages.length > 0 && !messages.some((m) => typeof m.area_index === "number")
  const isOld = oldMessages || areaCount > MAX_AREAS_ON_PAGE
  return isOld ? LEGACY_MAX_AREAS_ON_PAGE : MAX_AREAS_ON_PAGE
}

/**
 * Mirrors the server's validator (app/schemas/brief.py — `validate_areas`).
 * A save that fails this is rejected with a 422, so callers must gate on it
 * rather than fire and surface an error.
 *
 * Valid means either untouched (nothing at all, or every role "none") or a
 * COMPLETE choice: exactly one primary and 2-5 items selected. A half-made
 * choice — selected items with no primary, or two primaries — is not
 * persistable.
 *
 * Takes anything with a `role`, because concept messages carry the same rule —
 * they just allow a single selection, hence the `min` override. The defaults
 * are the areas-of-focus bounds the SERVER enforces; don't pass anything else
 * for that list or the client will send saves the server rejects.
 */
export function roleSelectionSaveable(
  items: readonly { role?: AreaRole }[],
  min: number = MIN_SELECTED_AREAS,
  max: number = MAX_SELECTED_AREAS,
): boolean {
  if (items.length === 0) return true
  const selected = items.filter((a) => roleOf(a) !== "none")
  if (selected.length === 0) return true
  const primaries = selected.filter((a) => roleOf(a) === "primary").length
  return primaries === 1 && selected.length >= min && selected.length <= max
}

/** A freshly generated area has NO `role` key at all — the generator doesn't
 *  write one, and the server's model fills the default in only once it parses.
 *  Reading it raw, `undefined !== "none"` counted every untouched area as
 *  selected, so a brand-new set looked like "5 chosen, no primary" — invalid,
 *  for entirely the wrong reason. */
function roleOf(area: { role?: AreaRole }): AreaRole {
  return area.role ?? "none"
}

/**
 * Has a COMPLETE choice actually been made: exactly one primary, and 2-5 used.
 *
 * Different question from `roleSelectionSaveable`, which also accepts an
 * untouched set — that one asks "will the server store this", and the answer
 * for a set nobody has touched is yes. This asks "has someone decided", which
 * is what the client is there to do and what kickoff refuses to start without.
 */
export function roleSelectionComplete(
  items: readonly { role?: AreaRole }[],
  min: number = MIN_SELECTED_AREAS,
  max: number = MAX_SELECTED_AREAS,
): boolean {
  const selected = items.filter((a) => roleOf(a) !== "none")
  if (selected.length === 0) return false
  const primaries = selected.filter((a) => roleOf(a) === "primary").length
  return primaries === 1 && selected.length >= min && selected.length <= max
}
