import { useState } from "react"
import { ContentLanguage } from "@/types"
import { documentsApi } from "@/lib/api/documents"
import {
  docLanguageKind,
  documentOtherLanguageNote,
  fileRowLanguageText,
  type DocLanguageKind,
} from "@/lib/docLanguageStatus"

// "other" = the file is in the other language, or in both. It is accepted
// (answers are still written in the cycle language); it only gets a note.
export type DocLang = "checking" | "ok" | "other"

export interface CheckedDoc {
  file: File
  lang: DocLang
  kind?: DocLanguageKind
  /** Small line under the file name, e.g. "English — answers in Arabic". */
  languageText?: string | null
}

/** Same file picked twice (same name, size and last-modified time). */
function isSameFile(a: File, b: File): boolean {
  return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified
}

// Tracks the language of each picked document for the department upload
// dialogs (Start Session and the session's Upload documents dialog).
// Department question answering accepts English AND Arabic files, so a file in
// the other language is never blocked — it gets an amber row and a yellow note
// saying the answers will be written in the cycle language. See
// AIAnnualReporting/.claude/plans/bilingual-department-answers.md.
export function useDocLanguageCheck(cycleLang: ContentLanguage) {
  const [docs, setDocs] = useState<CheckedDoc[]>([])

  const _check = (files: File[]) => {
    files.forEach((file) => {
      documentsApi
        .checkLanguage(file, cycleLang)
        .then((res) => {
          const kind = docLanguageKind(res.detected_language, cycleLang)
          const lang: DocLang = kind === "same" ? "ok" : "other"
          const languageText = fileRowLanguageText(kind, cycleLang)
          // Update THIS file only, by reference — never touch the others.
          setDocs((prev) =>
            prev.map((d) => (d.file === file ? { ...d, lang, kind, languageText } : d)),
          )
        })
        .catch(() => {
          // The note is only information, so a failed check just shows no note.
          setDocs((prev) =>
            prev.map((d) => (d.file === file ? { ...d, lang: "ok" } : d)),
          )
        })
    })
  }

  // Append newly picked files as "checking", then check each. A file that is
  // already in the list is ignored, so it can't be uploaded twice.
  const addFiles = (files: File[]) => {
    const fresh = files.filter(
      (file, index) =>
        !docs.some((d) => isSameFile(d.file, file)) &&
        files.findIndex((other) => isSameFile(other, file)) === index,
    )
    if (fresh.length === 0) return
    setDocs((prev) => [...prev, ...fresh.map((file) => ({ file, lang: "checking" as DocLang }))])
    _check(fresh)
  }

  const removeAt = (idx: number) =>
    setDocs((prev) => prev.filter((_, i) => i !== idx))

  const reset = () => setDocs([])

  // Replace the whole list (e.g. restoring files after a failed upload) and re-check.
  const setAll = (files: File[]) => {
    setDocs(files.map((file) => ({ file, lang: "checking" as DocLang })))
    _check(files)
  }

  const files = docs.map((d) => d.file)
  const anyChecking = docs.some((d) => d.lang === "checking")
  const otherDocs = docs.filter((d) => d.lang === "other")
  // Never blocks: the language note is information, not an error. A check
  // still running when the user clicks just means no note for that file.
  const blocked = false
  const note = documentOtherLanguageNote(
    cycleLang,
    otherDocs.map((d) => d.kind ?? "other"),
  )

  return { docs, files, addFiles, removeAt, reset, setAll, anyChecking, otherDocs, blocked, note }
}
