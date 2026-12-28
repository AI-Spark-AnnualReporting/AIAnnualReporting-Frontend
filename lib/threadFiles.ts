/**
 * Files attached to a Communication Hub thread: the check before sending, and
 * the download link. The rules mirror Centriyon's own, which has the last word.
 */

import { fileTooBigMessage } from "./clientUpload.ts"

export const THREAD_FILE_TYPES = [".pdf", ".xlsx", ".csv", ".docx", ".txt"]
const THREAD_FILE_MAX_MB = 50

/** Why this file can't be sent, in plain words, or null when it can. */
export function threadFileProblem(file: { name: string; size: number }): string | null {
  const name = file.name.toLowerCase()
  const allowed = THREAD_FILE_TYPES.some((type) => name.endsWith(type))
  if (!allowed) return `This file type isn't supported. Allowed: ${THREAD_FILE_TYPES.join(", ")}.`
  if (file.size === 0) return `${file.name} is empty.`
  return fileTooBigMessage(file, THREAD_FILE_MAX_MB)
}

/** The storage link, made to save the file under its own name. */
export function threadFileDownloadLink(url: string, filename: string): string {
  const link = new URL(url)
  link.searchParams.set("download", filename)
  return link.toString()
}
