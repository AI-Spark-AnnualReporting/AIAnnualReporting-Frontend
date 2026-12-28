/**
 * Pure helpers for the Design kit's rows (fonts, last year's report, references,
 * brief, report content): file checks, font matching and the words shown. No
 * React here, so it is easy to test.
 * Plans: Centriton/.claude/plans/design/design-kit-islands.md and fonts-in-chat.md
 */

import type { FontRole, QuestionAnswer } from "@/lib/designTalk"

export type FileKind = "font" | "last_year_report" | "reference" | "brief"

interface FileRule {
  extensions: string[]
  maxMb: number
  problem: string
}

export const FILE_RULES: Record<FileKind, FileRule> = {
  font: { extensions: ["ttf", "otf", "woff", "woff2"], maxMb: 10, problem: "Fonts must be TTF, OTF, WOFF or WOFF2 files." },
  last_year_report: { extensions: ["pdf"], maxMb: 50, problem: "Last year's report must be a PDF file." },
  reference: { extensions: ["pdf", "png", "jpg", "jpeg", "webp"], maxMb: 50, problem: "References must be PDF, PNG, JPG or WEBP files." },
  brief: { extensions: ["pdf", "docx", "txt"], maxMb: 20, problem: "The design brief must be a PDF, DOCX or TXT file." },
}

/** Why a file can't be added, in plain words; null when it's fine. The server checks again, more deeply. */
export function kitFileProblem(kind: FileKind, file: { name: string; size: number }): string | null {
  const rule = FILE_RULES[kind]
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : ""
  if (kind === "font" && extension === "zip") return "Unzip it and add the font files inside."
  if (!rule.extensions.includes(extension)) return rule.problem
  if (file.size === 0) return "That file is empty. Choose it again."
  if (file.size > rule.maxMb * 1024 * 1024) return `That file is larger than ${rule.maxMb} MB. Add a smaller one.`
  return null
}

/** The `accept` list for a file input. */
export function acceptList(kind: FileKind): string {
  return FILE_RULES[kind].extensions.map((extension) => `.${extension}`).join(",")
}

/** "820 KB", "4.2 MB". */
export function sizeWords(bytes: number | null | undefined): string {
  if (!bytes) return ""
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** "FY-2024" -> "FY 2024"; an unknown year -> "Year not known". */
export function periodWords(period: string | null | undefined): string {
  const year = /^FY-(\d{4})$/.exec((period ?? "").trim())
  return year ? `FY ${year[1]}` : "Year not known"
}

/** The closed Last year's report row's line. */
export function lastYearLine(report: { file_name: string; missing?: boolean } | undefined, uploaded: number): string {
  if (report?.missing) return "Removed from your uploaded reports"
  if (report) return report.file_name
  if (uploaded > 0) return uploaded === 1 ? "1 of your uploaded reports can be used" : `${uploaded} of your uploaded reports can be used`
  return "So this year can build on it, or break from it"
}

/** "1 file" / "3 files". */
export function countWords(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`
}

export interface FontFacts {
  family: string
  style: string
  weight: number
  italic: boolean
  variable: boolean
  /** Which alphabets it has. Missing on fonts added before this was read. */
  latin?: boolean
  arabic?: boolean
}

/** "ManifaPro2 Family" → "manifapro2": only letters and digits, without words that aren't part of the name. */
export function fontNameKey(name: string | undefined): string {
  return (name ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b(family|typeface|font)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "")
}

export interface FontMatches<T, F> {
  faces: { face: T; files: F[] }[]
  /** Files that match no typeface the guideline names. */
  others: F[]
}

/**
 * Puts each uploaded font under the typeface it belongs to. An exact name wins;
 * else the longest typeface name the file's family starts with ("Aramco Ghawar
 * Light" belongs to "Aramco Ghawar"). Nothing is forced: the rest go to `others`.
 */
export function matchFonts<T extends { family?: string }, F extends { font?: FontFacts | null }>(
  typefaces: T[], files: F[],
): FontMatches<T, F> {
  const faces = typefaces.map((face) => ({ face, key: fontNameKey(face.family), files: [] as F[] }))
  const others: F[] = []
  for (const file of files) {
    const key = fontNameKey(file.font?.family)
    const exact = faces.find((item) => item.key && item.key === key)
    const begins = faces
      .filter((item) => item.key.length >= 4 && key.startsWith(item.key))
      .sort((a, b) => b.key.length - a.key.length)[0]
    const home = exact ?? begins
    if (home) home.files.push(file)
    else others.push(file)
  }
  return { faces: faces.map(({ face, files: found }) => ({ face, files: found })), others }
}

/** "Bold Italic", or the weight number when the font doesn't name its style. */
export function fontStyleWords(font: FontFacts | null | undefined): string {
  if (!font) return ""
  if (font.variable) return "Variable"
  return font.style || String(font.weight)
}

/** Of several files of one family, the one closest to a regular upright weight (used for the "Aa"). */
export function bestSample<F extends { font?: FontFacts | null }>(files: F[]): F | undefined {
  const distance = (file: F) => Math.abs((file.font?.weight ?? 400) - 400) + (file.font?.italic ? 1000 : 0)
  return [...files].sort((a, b) => distance(a) - distance(b))[0]
}

/** One typeface the user can choose, whether the guideline names it, it was uploaded, or both. */
export interface FontFamily<F = unknown> {
  name: string
  files: (F & { id: string; url?: string | null; font?: FontFacts | null })[]
  /** What the guideline says it is for, and the page that says so. */
  use?: string
  sheet?: number
  /** The guideline's picture of it. */
  asset?: string | null
}

/** Every typeface to choose from: the guideline's first, then the user's own, each name once. */
export function fontFamilies<F extends FontFamily["files"][number]>(
  typefaces: { family?: string; role?: string; sheets?: number[]; asset?: string | null }[], files: F[],
): FontFamily[] {
  const named = typefaces.filter((face) => face.family?.trim())
  const { faces, others } = matchFonts(named, files)
  const families = new Map<string, FontFamily>()
  for (const { face, files: found } of faces) {
    const known = families.get(face.family!)
    if (known) known.files.push(...found)
    else families.set(face.family!, { name: face.family!, files: [...found], use: face.role, sheet: face.sheets?.[0], asset: face.asset })
  }
  for (const file of others) {
    const name = file.font?.family
    if (!name) continue
    const known = families.get(name)
    if (known) known.files.push(file)
    else families.set(name, { name, files: [file] })
  }
  return [...families.values()]
}

/** "Arabic" or "Latin" when none of these files has the letters this report is written in; else null. */
export function lacksLetters(files: { font?: FontFacts | null }[], language: string | undefined): string | null {
  const alphabet = language === "arabic" ? "arabic" : "latin"
  if (files.length === 0 || files.some((file) => file.font?.[alphabet] !== false)) return null
  return alphabet === "arabic" ? "Arabic" : "Latin"
}

/** "Headings: Manifa · Body: left to your design team"; null while nothing is chosen. */
export function fontChoiceLine(choice: Partial<Record<FontRole, QuestionAnswer | null>> | undefined): string | null {
  const words = (answer: QuestionAnswer) => (answer.kind === "decide" ? "your design team decides" : answer.family || answer.text)
  const parts: string[] = []
  if (choice?.headings) parts.push(`Headings: ${words(choice.headings)}`)
  if (choice?.body) parts.push(`Body: ${words(choice.body)}`)
  return parts.length > 0 ? parts.join(" · ") : null
}

export interface ReportFacts {
  name?: string | null
  fiscal_year?: number | null
  headline?: string | null
  word_count?: number | null
  /** "english" or "arabic". */
  language?: string
  /** Its opening words, for trying a font on; empty when it has no prose. */
  sample?: string
  sections: string[]
  messages: { name: string; role: string }[]
  areas: { name: string; role: string }[]
}

/** "9 sections · 4,570 words"; an honest line when there is nothing to count. */
export function reportLine(report: ReportFacts | undefined): string {
  if (!report) return "From your approved report"
  const parts: string[] = []
  if (report.sections.length > 0) parts.push(countWords(report.sections.length, "section"))
  if (report.word_count) parts.push(countWords(report.word_count, "word"))
  return parts.join(" · ") || "From your approved report"
}

/** How sure a row is: nothing yet, partly there (the guideline has some of it), or there. */
export type RowTone = "missing" | "part" | "ready" | "working" | "failed"

/** The tone of the fonts row: named by the guideline is only part of the way; files make it ready. */
export function fontsTone(named: number, files: number): RowTone {
  if (files > 0) return "ready"
  return named > 0 ? "part" : "missing"
}

/** The closed line of the fonts row. */
export function fontsLine(named: number, withFiles: number, files: number): string {
  if (named === 0) return files > 0 ? `${countWords(files, "file")} added` : "Add your font files"
  if (files === 0) return `${named} in your guideline · files needed`
  return `${withFiles} of ${named} have files`
}

/** The closed line of the references row. */
export function referencesLine(hasGuideline: boolean, added: number): string {
  if (hasGuideline && added > 0) return `From your guideline · ${added} added by you`
  if (hasGuideline) return "From your guideline"
  return added > 0 ? `${countWords(added, "file")} added` : "Add designs you like"
}

/** The closed line of the brief row: the first words typed, else the files, else the invitation. */
export function briefLine(text: string, files: number): string {
  const words = text.trim().replace(/\s+/g, " ")
  if (words) return words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words
  return files > 0 ? `${countWords(files, "file")} added` : "What the report is for, and who reads it"
}
