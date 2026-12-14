/**
 * What to tell the PM after a kickoff in which some departments' questions
 * couldn't be generated (there are no fallback questions any more). Null when
 * every department got its questions.
 */
export function failedDepartmentsMessage(failed: string[] | undefined): string | null {
  if (!failed || failed.length === 0) return null
  const names = joinNames(failed)
  const verb = failed.length === 1 ? "its" : "their"
  return `Questions couldn't be generated for ${names}. Open Generated Questions and use Generate questions on ${verb} row to try again.`
}

/** "IT" / "IT and Legal" / "IT, Legal and HR". */
function joinNames(names: string[]): string {
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}
