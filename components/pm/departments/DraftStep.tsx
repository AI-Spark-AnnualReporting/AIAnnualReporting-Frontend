"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { AlertTriangle, Check, FileText, Loader2, RefreshCw, Send } from "lucide-react"
import { DraftBuildLoader } from "@/components/department/draft-build-loader"
import { WorkspaceBar, WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ProsePreview } from "@/components/ui/prose-preview"
import { useAiStep } from "@/hooks/useAiStep"
import { useRefreshDepartment, type DraftWriter } from "@/hooks/useDepartmentWorkspace"
import { useReviewAnswers } from "@/hooks/useHod"
import {
  useFinalizeSession,
  useSaveDraft,
} from "@/hooks/useSessions"
import { canEditSession, draftContent, isDraftStale } from "@/lib/session"
import type { Session } from "@/types"

const AUTOSAVE_MS = 1000

interface DraftStepProps {
  session: Session
  /** At least one question has a real answer, so a draft can be written. */
  hasAnswers: boolean
  writer: DraftWriter
  onApproved: () => void
}

/** Step 3. Write the draft, edit it, submit it, then approve it or send it back. */
export function DraftStep({ session, hasAnswers, writer, onApproved }: DraftStepProps) {
  const [confirmRewrite, setConfirmRewrite] = useState(false)
  const { write, canWrite, draftExists, creditsReason } = writer
  const canEdit = canEditSession(session.status)

  const rewrite = () => {
    setConfirmRewrite(false)
    void write()
  }

  if (writer.isWriting) return <DraftBuildLoader />

  if (!draftExists) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <FileText className="mx-auto h-7 w-7 text-slate-300" />
        <p className="mt-3 text-sm font-bold text-[#1A1D2E]">No draft yet</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
          {creditsReason ??
            (hasAnswers
              ? "The draft is written from the answers and the additional insights."
              : "Answer at least one question first.")}
        </p>
        {canEdit && (
          <WorkspaceButton tone="primary" className="mt-4" onClick={() => void write()} disabled={!canWrite}>
            Write draft
          </WorkspaceButton>
        )}
      </div>
    )
  }

  return (
    <>
      {session.status === "reopened" && session.review_notes && (
        <p className="mb-4 whitespace-pre-line rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span className="font-bold">Changes needed: </span>{session.review_notes}
        </p>
      )}
      {canEdit && isDraftStale(session) && (
        <p className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          The answers changed after this draft was written. Write it again to include them.
        </p>
      )}
      <DraftEditor
        // A new draft or a new status starts the editor again from the server's text.
        key={`${session.draft_generated_at}-${session.status}`}
        session={session}
        canEdit={canEdit}
        rewriteDisabled={!canWrite}
        rewriteTitle={creditsReason ?? undefined}
        onRewrite={() => setConfirmRewrite(true)}
        onApproved={onApproved}
      />
      <ConfirmDialog
        open={confirmRewrite}
        onOpenChange={setConfirmRewrite}
        title="Write the draft again?"
        description="This replaces the current draft and any edits you made to it. If the answers changed, the headings are rebuilt too."
        confirmLabel="Write again"
        onConfirm={rewrite}
      />
    </>
  )
}

function DraftEditor({
  session, canEdit, rewriteDisabled, rewriteTitle, onRewrite, onApproved,
}: {
  session: Session
  canEdit: boolean
  rewriteDisabled: boolean
  rewriteTitle?: string
  onRewrite: () => void
  onApproved: () => void
}) {
  const id = session.session_id
  const saveDraft = useSaveDraft()
  const finalize = useFinalizeSession()
  const refresh = useRefreshDepartment(id)
  const [typed, setTyped] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const waiting = useRef<string | null>(null)

  const text = typed ?? draftContent(session)

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current)
  }
  const saveNow = () => {
    stopTimer()
    const content = waiting.current
    if (content === null) return
    waiting.current = null
    saveDraft.mutate(
      { sessionId: id, content },
      {
        onError: () => {
          // Keep it for Try again, unless something newer was typed.
          if (waiting.current === null) waiting.current = content
        },
      },
    )
  }
  const change = (content: string) => {
    setTyped(content)
    waiting.current = content
    stopTimer()
    timer.current = setTimeout(saveNow, AUTOSAVE_MS)
  }
  useEffect(() => stopTimer, [])

  const submit = async () => {
    // The submission carries the text itself; a late autosave would be refused.
    stopTimer()
    waiting.current = null
    try {
      await finalize.mutateAsync({ sessionId: id, data: { final_content: text } })
      await refresh()
    } catch {
      // The hook shows the error; keep the text ready to save again.
      waiting.current = text
    } finally {
      setConfirmSubmit(false)
    }
  }

  const saveText = saveDraft.isPending ? "Saving…" : saveDraft.isSuccess ? "Saved" : ""
  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-[#1A1D2E]">Draft</h2>
          <div className="flex flex-wrap items-center gap-2">
            {saveDraft.isError ? (
              <button type="button" onClick={saveNow} className="text-xs font-bold text-rose-600 underline">
                Couldn&apos;t save. Try again
              </button>
            ) : (
              <span role="status" className="text-xs text-slate-500">{saveText}</span>
            )}
            {canEdit && (
              <>
                <Link
                  href={`/department/sessions/${id}/outline`}
                  onClick={saveNow}
                  className="rounded-lg px-2 py-2 text-xs font-bold text-[#4040c8] hover:underline"
                >
                  Headings and tone
                </Link>
                <WorkspaceButton onClick={onRewrite} disabled={rewriteDisabled} title={rewriteTitle}>
                  <RefreshCw className="h-3.5 w-3.5" /> Write again
                </WorkspaceButton>
                <WorkspaceButton
                  onClick={() => {
                    saveNow()
                    setEditing(!editing)
                  }}
                >
                  {editing ? "Show preview" : "Edit"}
                </WorkspaceButton>
              </>
            )}
          </div>
        </div>
        <div className="p-5">
          {editing && canEdit ? (
            <textarea
              value={text}
              onChange={(event) => change(event.target.value)}
              onBlur={saveNow}
              dir="auto"
              aria-label="Draft text"
              className="min-h-[500px] w-full resize-y rounded-xl border border-slate-200 p-3 font-mono text-sm leading-relaxed outline-none focus:border-[#4040c8]"
            />
          ) : (
            <ProsePreview content={text} dir={session.content_language === "arabic" ? "rtl" : "ltr"} />
          )}
        </div>
      </section>

      {canEdit && (
        <WorkspaceBar message="Read the draft, then submit it for approval.">
          <WorkspaceButton
            tone="primary"
            onClick={() => setConfirmSubmit(true)}
            disabled={!text.trim() || finalize.isPending}
          >
            {session.status === "reopened" ? "Submit again" : "Submit draft"}
          </WorkspaceButton>
        </WorkspaceBar>
      )}
      {session.status === "submitted" && <ReviewBar sessionId={id} onApproved={onApproved} />}

      <ConfirmDialog
        open={confirmSubmit}
        onOpenChange={setConfirmSubmit}
        title="Submit this draft?"
        description="The answers and the draft are locked after this. You can then approve it, or send it back to change it."
        confirmLabel="Submit"
        variant="default"
        isLoading={finalize.isPending}
        onConfirm={submit}
      />
    </>
  )
}

/** Approve a submitted department, or send it back with a note. */
function ReviewBar({ sessionId, onApproved }: { sessionId: string; onApproved: () => void }) {
  const review = useReviewAnswers(sessionId)
  const refresh = useRefreshDepartment(sessionId)
  // Both actions run an AI step on the server.
  const credits = useAiStep("annual.documents")
  const [note, setNote] = useState<string | null>(null)
  const blocked = review.isPending || credits.blocked

  const approve = () => {
    review.mutate({ action: "approved" }, {
      onSuccess: async () => {
        onApproved()
        await refresh()
      },
    })
  }
  const sendBack = () => {
    if (!note?.trim()) return
    review.mutate({ action: "reopened", review_notes: note.trim() }, {
      onSuccess: async () => {
        setNote(null)
        await refresh()
      },
    })
  }

  return (
    <>
      <WorkspaceBar message={credits.reason ?? "Approve this department, or send it back for changes."}>
        <WorkspaceButton onClick={() => setNote("")} disabled={blocked}>
          <Send className="h-3.5 w-3.5" /> Send back
        </WorkspaceButton>
        <WorkspaceButton tone="primary" onClick={approve} disabled={blocked}>
          {review.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Approve
        </WorkspaceButton>
      </WorkspaceBar>
      <ConfirmDialog
        open={note !== null}
        onOpenChange={(open) => !open && setNote(null)}
        title="Send back for changes"
        description="Say what needs to change. The answers and the draft can be edited again."
        confirmLabel="Send back"
        variant="default"
        isLoading={review.isPending}
        onConfirm={sendBack}
      >
        <textarea
          value={note ?? ""}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          dir="auto"
          aria-label="What needs to change"
          className="w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#4040c8]"
        />
      </ConfirmDialog>
    </>
  )
}
