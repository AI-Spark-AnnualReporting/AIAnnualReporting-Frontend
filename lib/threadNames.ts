/** Where a shared page comes from: "Najd Foods · Test v1 · ". Empty on other
 *  threads. Only Spark gets a company name; everyone else is in their own. */
export function sharedFrom(thread: { link_path?: string | null, company_name?: string | null, cycle_name?: string | null }): string {
  if (!thread.link_path) return ""
  const parts = [thread.company_name, thread.cycle_name].filter(Boolean)
  return parts.map((part) => `${part} · `).join("")
}

/** A thread's name in the bell: "Kickoff Questionnaire · Test v1". */
export function withCycle(name: string, thread: { cycle_name?: string | null }): string {
  return thread.cycle_name ? `${name} · ${thread.cycle_name}` : name
}
