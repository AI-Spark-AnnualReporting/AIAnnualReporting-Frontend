/**
 * Upload helpers: the size check before sending, and the message shown when an
 * upload fails (feedback F19 — a 14 MB file "failed under the 20 MB limit with
 * no clear error", and nobody knew the limit was per file). Used by the client
 * share page and the department user's upload pop-ups.
 *
 * The limit itself comes from the server (useUploadLimit), never a copy here.
 * It is undefined until loaded: then the early check is skipped and the
 * server's own check still refuses a file that is too big.
 */

/** How long the page waits for one upload. The server now replies as soon as
 *  the file is stored (reading it happens afterwards), so this only has to
 *  cover sending one file at the size limit on a slow connection. */
export const CLIENT_UPLOAD_TIMEOUT_MS = 120_000

/** The "too big" message, or null when the file is within the limit (or the
 *  limit isn't known yet). */
export function fileTooBigMessage(
  file: { name: string; size: number },
  maxFileMb: number | undefined,
): string | null {
  if (maxFileMb === undefined) return null
  const sizeMb = file.size / (1024 * 1024)
  if (sizeMb <= maxFileMb) return null
  return (
    `${file.name} is ${sizeMb.toFixed(1)} MB. Each file can be up to ${maxFileMb} MB — ` +
    "please upload a smaller or compressed version."
  )
}

/** The shape of an axios error, as far as this file needs it. */
interface UploadError {
  code?: string
  response?: { status?: number; data?: { detail?: unknown } }
}

/** What to tell the client when an upload failed, in plain words. The server's
 *  own reason (wrong type, wrong language, too big) wins when there is one. */
export function uploadErrorMessage(
  error: unknown,
  filename: string,
  maxFileMb: number | undefined,
): string {
  const err = (error ?? {}) as UploadError
  const detail = err.response?.data?.detail
  if (typeof detail === "string" && detail.trim()) return detail
  if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
    return `Uploading ${filename} took too long. Check your connection and try again.`
  }
  if (!err.response) {
    return `We couldn't reach the server to upload ${filename}. Check your connection and try again.`
  }
  if (err.response.status === 413) {
    return maxFileMb === undefined
      ? `${filename} is too large.`
      : `${filename} is too large. Each file can be up to ${maxFileMb} MB.`
  }
  return `Couldn't upload ${filename}. Please try again.`
}
