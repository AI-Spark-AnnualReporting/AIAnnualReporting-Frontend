// Meeting transcripts of a cycle (spark_internal only).

import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { meetingTranscriptsApi, type MeetingTranscripts } from "@/lib/api/meetingTranscripts"
import { toast } from "sonner"

const transcriptsKey = (cycleId: string) => ["pm", "cycle", cycleId, "meeting-transcripts"]
const uploadKey = (cycleId: string) => ["upload-meeting-transcripts", cycleId]

/** The cycle's transcripts. Polled only while one is being read. */
export function useMeetingTranscripts(cycleId: string, enabled: boolean) {
  return useQuery({
    queryKey: transcriptsKey(cycleId),
    queryFn: () => meetingTranscriptsApi.list(cycleId),
    enabled: enabled && !!cycleId,
    staleTime: 0,
    refetchInterval: (query) => {
      const reading = query.state.data?.transcripts.some((t) => t.status === "processing")
      return reading ? 4000 : false
    },
  })
}

/** Shows the list the server answered a change with. */
function useShowList(cycleId: string) {
  const qc = useQueryClient()
  return async (data: MeetingTranscripts) => {
    // A poll already on its way would put the older list back.
    await qc.cancelQueries({ queryKey: transcriptsKey(cycleId) })
    qc.setQueryData(transcriptsKey(cycleId), data)
  }
}

/** Uploads files one after another. A file that fails says why; the rest go on. */
export function useUploadTranscripts(cycleId: string) {
  const showList = useShowList(cycleId)
  return useMutation({
    mutationKey: uploadKey(cycleId),
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        try {
          await showList(await meetingTranscriptsApi.upload(cycleId, file))
        } catch (error) {
          const reason = (error as { message?: string })?.message || "It couldn't be uploaded. Please try again."
          toast.error(`${file.name}: ${reason}`)
        }
      }
    },
  })
}

/** True while transcripts are being uploaded for this cycle. */
export function useIsUploadingTranscripts(cycleId: string): boolean {
  return useIsMutating({ mutationKey: uploadKey(cycleId) }) > 0
}

/** Runs one change on one transcript and shows the new list. */
function useTranscriptChange(cycleId: string, change: (id: string) => Promise<MeetingTranscripts>) {
  const qc = useQueryClient()
  const showList = useShowList(cycleId)
  return useMutation({
    mutationFn: change,
    onSuccess: showList,
    onError: (error: { message?: string }) => {
      toast.error(error?.message || "That didn't work. Please try again.")
      void qc.invalidateQueries({ queryKey: transcriptsKey(cycleId) })
    },
  })
}

export function useRemoveTranscript(cycleId: string) {
  return useTranscriptChange(cycleId, (id) => meetingTranscriptsApi.remove(cycleId, id))
}

export function useRetryTranscript(cycleId: string) {
  return useTranscriptChange(cycleId, (id) => meetingTranscriptsApi.retry(cycleId, id))
}
