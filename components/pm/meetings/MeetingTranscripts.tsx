"use client"

import { useRef, useState } from "react"
import { CheckCircle2, FileText, Loader2, RefreshCw, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  useIsUploadingTranscripts, useMeetingTranscripts, useRemoveTranscript, useRetryTranscript, useUploadTranscripts,
} from "@/hooks/useMeetingTranscripts"
import { useUploadLimit } from "@/hooks/useUploadLimit"
import type { MeetingTranscript } from "@/lib/api/meetingTranscripts"
import { isTranscriptFile, TRANSCRIPT_EXTENSIONS } from "@/lib/meetingTranscripts"

/**
 * Upload meeting transcripts. Spark only. The AI reads each file in the
 * background and saves a summary; nothing is shown or approved here.
 * Used in the kickoff window and, after kickoff, from the cycle page.
 */
export function MeetingTranscripts({ cycleId }: { cycleId: string }) {
  const { data, isLoading, isError, refetch } = useMeetingTranscripts(cycleId, true)
  const upload = useUploadTranscripts(cycleId)
  const uploading = useIsUploadingTranscripts(cycleId)
  const removeTranscript = useRemoveTranscript(cycleId)
  const maxSizeMb = useUploadLimit()
  const inputRef = useRef<HTMLInputElement>(null)
  const [deleting, setDeleting] = useState<MeetingTranscript | null>(null)

  if (isLoading) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
  if (isError || !data) {
    return (
      <p className="flex items-center gap-3 text-sm text-destructive">
        Couldn&apos;t load the transcripts.
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>
      </p>
    )
  }

  const roomLeft = data.max_transcripts - data.transcripts.length

  /** Upload the files that can be read; say why each other one can't. */
  const uploadFiles = (files: File[]) => {
    const accepted: File[] = []
    for (const file of files) {
      if (!isTranscriptFile(file.name)) {
        toast.error(`${file.name}: use a ${TRANSCRIPT_EXTENSIONS.join(", ")} file.`)
      } else if (maxSizeMb && file.size > maxSizeMb * 1024 * 1024) {
        toast.error(`${file.name} is larger than ${maxSizeMb} MB.`)
      } else if (accepted.length >= roomLeft) {
        toast.error(`${file.name}: a report can have up to ${data.max_transcripts} transcripts.`)
      } else {
        accepted.push(file)
      }
    }
    if (accepted.length > 0) upload.mutate(accepted)
  }

  return (
    // min-w-0: without it a long file name makes the pop-up wider than a phone.
    <div className="min-w-0 space-y-4">
      {data.transcripts.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {data.transcripts.map((transcript) => (
            <TranscriptRow
              key={transcript.id}
              cycleId={cycleId}
              transcript={transcript}
              onDelete={() => setDeleting(transcript)}
            />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={TRANSCRIPT_EXTENSIONS.join(",")}
          aria-label="Meeting transcripts"
          className="hidden"
          onChange={(event) => {
            uploadFiles(Array.from(event.target.files ?? []))
            event.target.value = "" // so the same file can be chosen again
          }}
        />
        <Button variant="outline" disabled={uploading || roomLeft <= 0} onClick={() => inputRef.current?.click()}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? "Uploading…" : "Upload transcripts"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {TRANSCRIPT_EXTENSIONS.join(", ")} · up to {data.max_transcripts} · any language
        </span>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => { if (!open) setDeleting(null) }}
        title="Delete this transcript?"
        description={`"${deleting?.filename ?? ""}" won't be used any more. Questions and drafts already written stay as they are.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => {
          if (deleting) removeTranscript.mutate(deleting.id)
          setDeleting(null)
        }}
      />
    </div>
  )
}

/** One uploaded file: its name, where the reading stands, and its buttons. */
function TranscriptRow({
  cycleId, transcript, onDelete,
}: {
  cycleId: string
  transcript: MeetingTranscript
  onDelete: () => void
}) {
  const retry = useRetryTranscript(cycleId)

  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{transcript.filename}</p>
        {transcript.status === "failed" && (
          <p className="text-xs text-destructive">{transcript.error_message}</p>
        )}
      </div>
      {transcript.status === "processing" && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-indigo-700">
          <Loader2 className="h-3 w-3 animate-spin" /> Reading
        </span>
      )}
      {transcript.status === "ready" && transcript.nothing_useful && (
        <span className="text-xs text-muted-foreground">Nothing useful found</span>
      )}
      {transcript.status === "ready" && !transcript.nothing_useful && (
        <span className="flex items-center gap-1.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-3 w-3" /> Ready
        </span>
      )}
      {transcript.status === "failed" && (
        <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(transcript.id)}>
          <RefreshCw className="h-3.5 w-3.5" /> Try again
        </Button>
      )}
      <Button size="sm" variant="ghost" aria-label={`Delete ${transcript.filename}`} onClick={onDelete}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  )
}
