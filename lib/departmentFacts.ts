/** Checks for the Department Claims edit box. The number rule mirrors
 *  DepartmentClaimRequest on the backend. */

/** "2400", "12.5", "-3" or "2,400". */
export function isPlainNumber(value: string): boolean {
  return /^-?[0-9]+(\.[0-9]+)?$/.test(value.trim().replace(/,/g, ""))
}

/** True when the sentence states this number, commas ignored. */
export function sentenceHasNumber(text: string, value: string): boolean {
  const wanted = Math.abs(Number(value.trim().replace(/,/g, "")))
  const found = text.replace(/,/g, "").match(/[0-9]+(\.[0-9]+)?/g) ?? []
  return found.some((number) => Number(number) === wanted)
}
