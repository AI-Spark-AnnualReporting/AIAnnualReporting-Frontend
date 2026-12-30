// Meeting transcripts of a cycle. spark_internal only; the server refuses
// everyone else. Every change answers with the whole list. The summary the AI
// writes is saved on the server and never sent here.
// Plan: AIAnnualReporting/.claude/plans/meeting-transcripts.md

import { apiClient } from "@/lib/api/client"

export interface MeetingTranscript {
  id: string
  filename: string
  status: "processing" | "ready" | "failed"
  error_message: string | null
  /** It was read, but nothing in it is useful for the report. */
  nothing_useful: boolean
}

export interface MeetingTranscripts {
  transcripts: MeetingTranscript[]
  max_transcripts: number
}

const base = (cycleId: string) => `/pm/cycles/${cycleId}/meeting-transcripts`

export const meetingTranscriptsApi = {
  list: async (cycleId: string): Promise<MeetingTranscripts> => {
    const { data } = await apiClient.get<MeetingTranscripts>(base(cycleId))
    return data
  },

  upload: async (cycleId: string, file: File): Promise<MeetingTranscripts> => {
    const form = new FormData()
    form.append("file", file)
    const { data } = await apiClient.post<MeetingTranscripts>(base(cycleId), form, {
      // Drop the JSON default so the browser sets the multipart boundary.
      headers: { "Content-Type": undefined },
      timeout: 120000, // a big file on a slow line; the AI runs in the background
    })
    return data
  },

  remove: async (cycleId: string, id: string): Promise<MeetingTranscripts> => {
    const { data } = await apiClient.delete<MeetingTranscripts>(`${base(cycleId)}/${id}`)
    return data
  },

  retry: async (cycleId: string, id: string): Promise<MeetingTranscripts> => {
    const { data } = await apiClient.post<MeetingTranscripts>(`${base(cycleId)}/${id}/summarize`)
    return data
  },
}
