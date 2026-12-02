/**
 * Department question-answering uploads accept English AND Arabic files.
 * A file in the other language is not blocked any more: it gets an amber row
 * and a yellow note saying the answers will still be written in the cycle
 * language (see AIAnnualReporting/.claude/plans/bilingual-department-answers.md).
 *
 * Plain functions with no imports, so `node lib/docLanguageStatus.test.ts` can
 * load this file directly.
 */

/** The cycle's language. Same values as ContentLanguage in @/types. */
export type CycleLanguage = "english" | "arabic"

/** How a file's language compares to the cycle's. */
export type DocLanguageKind = "same" | "other" | "mixed"

/** "Arabic" or "English", for messages. */
function languageName(language: CycleLanguage): string {
  return language === "arabic" ? "Arabic" : "English"
}

/** The language that is not the cycle's. */
function otherLanguage(language: CycleLanguage): CycleLanguage {
  return language === "arabic" ? "english" : "arabic"
}

/**
 * What a detected language means for a file on this cycle.
 * `detected` is what the backend found: "arabic", "english", "ambiguous"
 * (both languages) or "unknown" (too little text, a scan, an image).
 * Unknown or anything unexpected counts as "same", so no note is shown.
 */
export function docLanguageKind(
  detected: string | null | undefined,
  cycleLang: CycleLanguage,
): DocLanguageKind {
  const value = (detected ?? "").trim().toLowerCase()
  if (value === otherLanguage(cycleLang)) return "other"
  if (value === "ambiguous") return "mixed"
  return "same"
}

/** The yellow note above the file list, or null when every file is in the cycle language. */
export function documentOtherLanguageNote(
  cycleLang: CycleLanguage,
  kinds: DocLanguageKind[],
): string | null {
  const flagged = kinds.filter((kind) => kind !== "same")
  if (flagged.length === 0) return null

  const cycleName = languageName(cycleLang)
  const checkLine = "Please check the answers before you submit."

  if (flagged.length > 1) {
    return `${flagged.length} files are not only in ${cycleName} — answers will still be written in ${cycleName}. ${checkLine}`
  }
  if (flagged[0] === "mixed") {
    return `This file has both English and Arabic — answers will be written in ${cycleName}. ${checkLine}`
  }
  const otherName = languageName(otherLanguage(cycleLang))
  return `This file is in ${otherName} — answers will be written in ${cycleName}. ${checkLine}`
}

/** The small line under a file name, e.g. "English — answers in Arabic". Null for "same". */
export function fileRowLanguageText(
  kind: DocLanguageKind,
  cycleLang: CycleLanguage,
): string | null {
  const cycleName = languageName(cycleLang)
  if (kind === "other") {
    return `${languageName(otherLanguage(cycleLang))} — answers in ${cycleName}`
  }
  if (kind === "mixed") {
    return `English + Arabic — answers in ${cycleName}`
  }
  return null
}
