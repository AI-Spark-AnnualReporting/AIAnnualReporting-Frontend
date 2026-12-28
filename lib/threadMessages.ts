/** The messages on screen plus any new ones, in time order. Returns the same
 *  list when nothing is new. Messages match by id, so one never shows twice, and
 *  an older answer can't remove a message that was just sent. */
export function mergeMessages<T extends { id: string; created_at: string }>(shown: T[], latest: T[]): T[] {
  const shownIds = new Set(shown.map((m) => m.id))
  const added = latest.filter((m) => !shownIds.has(m.id))
  if (added.length === 0) return shown
  const all = [...shown, ...added]
  return all.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
}
