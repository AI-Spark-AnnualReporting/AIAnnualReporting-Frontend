// Rules for the meeting transcripts Spark uploads. No React.

import type { MeetingTranscript } from "./api/meetingTranscripts.ts"

export const TRANSCRIPT_EXTENSIONS = [".docx", ".pdf", ".txt", ".vtt", ".srt"]

const POLL_MS = 3000
const MAX_FAILED_CHECKS = 5

/** True when the file is a kind of transcript the server can read. */
export function isTranscriptFile(filename: string): boolean {
  const name = filename.toLowerCase()
  return TRANSCRIPT_EXTENSIONS.some((extension) => name.endsWith(extension))
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Wait until no transcript is being read any more, so the questions are written
 * with every meeting's summary. A short connection problem is ridden out.
 *
 * @param load Loads the cycle's transcripts as they are now.
 * @param isCancelled True once nobody is waiting (the page was left).
 * @returns The transcripts, all ready or failed. null when cancelled.
 * @throws The last error when the list can't be loaded several times in a row.
 */
export async function waitUntilRead(
  load: () => Promise<MeetingTranscript[]>,
  isCancelled: () => boolean,
  pollMs = POLL_MS,
): Promise<MeetingTranscript[] | null> {
  let failedChecks = 0
  while (!isCancelled()) {
    try {
      const transcripts = await load()
      failedChecks = 0
      if (isCancelled()) return null
      if (!transcripts.some((transcript) => transcript.status === "processing")) return transcripts
    } catch (error) {
      failedChecks += 1
      if (failedChecks >= MAX_FAILED_CHECKS) throw error
    }
    await wait(pollMs)
  }
  return null
}
