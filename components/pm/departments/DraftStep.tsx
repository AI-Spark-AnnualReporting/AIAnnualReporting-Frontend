"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { AlertTriangle, Check, CheckCircle2, FileText, Loader2, RefreshCw, Send, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { DraftBuildLoader } from "@/components/department/draft-build-loader"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ProsePreview } from "@/components/ui/prose-preview"
import { useAiStep } from "@/hooks/useAiStep"
import { useRefreshDepartment, type DraftWriter } from "@/hooks/useDepartmentWorkspace"
import { useReviewAnswers } from "@/hooks/useHod"
import {
  useAdjustTone,
  useFinalizeSession,
  useSaveDraft,
} from "@/hooks/useSessions"
import { TONE_OPTIONS } from "@/lib/constants"
import { allQuestionsAnswered, canEditSession, draftContent, isDraftStale } from "@/lib/session"
import { cn } from "@/lib/utils"
import type { Session } from "@/types"

const AUTOSAVE_MS = 1000

interface DraftStepProps {
  session: Session
  /** At least one question has a real answer, so a draft can be written. */
  hasAnswers: boolean
  writer: DraftWriter
  /** The spot in the pinned header for the draft's buttons (null until it is on screen). */
  actionsSlot: HTMLElement | null
  /** The department is assigned to another person, so "Send back" reaches them. */
  assignedToSomeoneElse: boolean
  /** Opens the Headings step, where the first draft is written. */
  onOpenHeadings: () => void
  onApproved: () => void
}

/** Step 4. Write the draft again, edit it, submit it, then approve it or send it back. */
export function DraftStep({
  session, hasAnswers, writer, actionsSlot, assignedToSomeoneElse, onOpenHeadings, onApproved,
}: DraftStepProps) {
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
              ? "The draft is written from the headings, the answers and the additional insights. Check the headings first."
              : "Answer at least one question first.")}
        </p>
        {canEdit && (
          <WorkspaceButton tone="primary" className="mt-4" onClick={onOpenHeadings} disabled={!hasAnswers}>
            Go to Headings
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
        actionsSlot={actionsSlot}
        assignedToSomeoneElse={assignedToSomeoneElse}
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
  session, canEdit, rewriteDisabled, rewriteTitle, onRewrite, onApproved, actionsSlot, assignedToSomeoneElse,
}: {
  session: Session
  canEdit: boolean
  rewriteDisabled: boolean
  rewriteTitle?: string
  onRewrite: () => void
  onApproved: () => void
  actionsSlot: HTMLElement | null
  assignedToSomeoneElse: boolean
}) {
  const id = session.session_id
  const saveDraft = useSaveDraft()
  const finalize = useFinalizeSession()
  const adjustTone = useAdjustTone()
  // No "approved" toast: the Facts step's loader shows it worked.
  const review = useReviewAnswers(id, { quietApproval: true })
  // Approving runs an AI step on the server.
  const approveCredits = useAiStep("annual.documents")
  // The PM did the work themselves: one "Approve draft" instead of Submit then Approve.
  const selfApprove = !assignedToSomeoneElse
  const refresh = useRefreshDepartment(id)
  const [typed, setTyped] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  // True while Adjust Tone is rewriting the draft: the text is about to change.
  const [toneBusy, setToneBusy] = useState(false)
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

  /** Submit the draft. When the PM did the work themselves there is nobody to
   *  review it, so it is approved straight after (moving on to Facts). */
  const submit = async () => {
    // The submission carries the text itself; a late autosave would be refused.
    stopTimer()
    waiting.current = null
    try {
      await finalize.mutateAsync({ sessionId: id, data: { final_content: text } })
    } catch {
      // The hook shows the error; keep the text ready to save again.
      waiting.current = text
      setConfirmSubmit(false)
      return
    }
    if (selfApprove) {
      try {
        await review.mutateAsync({ action: "approved" })
        onApproved()
      } catch {
        // The hook shows the error. The draft stays submitted, and Approve
        // shows in the pinned row to try again.
      }
    }
    setConfirmSubmit(false)
    await refresh()
  }

  /** Rewrite the whole draft in one tone with AI, then save it straight away:
   *  the AI call returns the text without storing it. Same as the department page. */
  const applyTone = async (tone: string) => {
    if (!text.trim()) return
    setToneBusy(true)
    try {
      const result = await adjustTone.mutateAsync({ sessionId: id, data: { content: text, target_tone: tone } })
      setTyped(result.adjusted_content)
      waiting.current = result.adjusted_content
      saveNow()
      toast.success(`Tone adjusted to ${tone}`)
    } catch {
      // useAdjustTone has already shown the error.
    } finally {
      setToneBusy(false)
    }
  }

  // The draft is changing (a tone rewrite or a save): submitting now could send
  // the old text, so Submit waits.
  const draftChanging = toneBusy || saveDraft.isPending
  // Sent back for changes and now going in again.
  const isResubmit = session.status === "reopened"
  const submitting = finalize.isPending || review.isPending
  const submitBlocked = selfApprove && approveCredits.blocked
  let submitLabel = "Submit draft"
  if (selfApprove) submitLabel = "Approve draft"
  else if (isResubmit) submitLabel = "Submit again"

  const saveText = saveDraft.isPending ? "Saving…" : saveDraft.isSuccess ? "Saved" : ""
  const wordCount = text.split(/\s+/).filter(Boolean).length
  const actions = (
    <>
        {saveDraft.isError ? (
          <button type="button" onClick={saveNow} className="text-xs font-bold text-rose-600 underline">
            Couldn&apos;t save. Try again
          </button>
        ) : (
          <span role="status" className="text-xs text-slate-500">{saveText}</span>
        )}
        <span className="text-xs text-slate-400">{wordCount} words</span>
        {canEdit && (
          <>
            <WorkspaceButton onClick={onRewrite} disabled={rewriteDisabled || toneBusy} title={rewriteTitle}>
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
            <WorkspaceButton
              tone="primary"
              onClick={() => setConfirmSubmit(true)}
              disabled={!text.trim() || submitting || draftChanging || submitBlocked}
              title={
                draftChanging
                  ? "Wait for the draft to finish updating"
                  : submitBlocked
                    ? approveCredits.reason ?? undefined
                    : selfApprove
                      ? "Read the draft, then approve it"
                      : "Read the draft, then submit it for approval"
              }
            >
              {draftChanging || submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : selfApprove ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {submitLabel}
            </WorkspaceButton>
          </>
        )}
        {session.status === "submitted" && (
          <ReviewActions sessionId={id} assignedToSomeoneElse={assignedToSomeoneElse} onApproved={onApproved} />
        )}
    </>
  )
  return (
    <>
      {/* The buttons live in the page's pinned header, under the step timeline,
          so Submit is always in view. A portal, because the header is drawn by
          the page while the buttons need this editor's text and saving state. */}
      {actionsSlot && createPortal(actions, actionsSlot)}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-[#1A1D2E]">Draft</h2>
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
        <aside className="space-y-5">
          <AdjustTonePanel
            canEdit={canEdit}
            hasText={!!text.trim()}
            busy={toneBusy}
            submitting={submitting}
            onApply={applyTone}
          />
          <SubmissionChecklist session={session} />
        </aside>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        onOpenChange={setConfirmSubmit}
        title={selfApprove ? "Approve this draft?" : isResubmit ? "Submit again?" : "Submit this draft?"}
        description={
          selfApprove
            ? "This submits and approves the draft in one step, and moves the department to Facts. The answers, headings and draft are locked after this."
            : isResubmit
              ? "The changes are locked again and the draft is ready for approval."
              : "The answers, headings and draft are locked after this. Next you can Approve it, which moves it to Facts, or Send back to change it."
        }
        confirmLabel={selfApprove ? "Approve draft" : isResubmit ? "Submit again" : "Submit"}
        variant="default"
        isLoading={submitting}
        onConfirm={submit}
      >
        {isDraftStale(session) && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            The answers changed after this draft was written, so it may not include them. Use Write again first if you need them.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}

/** Approve a submitted department, and "Send back" with a note when someone
 *  else is assigned to it (they are told). The PM's own work is approved with
 *  "Approve draft" instead, so this shows only Approve for it (to retry).
 *  Shown in the Draft step's pinned row. */
function ReviewActions({
  sessionId, assignedToSomeoneElse, onApproved,
}: {
  sessionId: string
  assignedToSomeoneElse: boolean
  onApproved: () => void
}) {
  const review = useReviewAnswers(sessionId, { quietApproval: true })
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
      {credits.reason && <span className="text-xs text-amber-700">{credits.reason}</span>}
      {assignedToSomeoneElse && (
        <WorkspaceButton onClick={() => setNote("")} disabled={blocked} title="Send back for changes">
          <Send className="h-3.5 w-3.5" /> Send back
        </WorkspaceButton>
      )}
      <WorkspaceButton tone="primary" onClick={approve} disabled={blocked} title="Approve this department">
        {review.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        Approve
      </WorkspaceButton>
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

/** "Adjust Tone", as on the department's draft page: rewrite the draft in one of
 *  five styles with AI. The rewritten text replaces the draft and is saved. */
function AdjustTonePanel({
  canEdit, hasText, busy, submitting, onApply,
}: {
  canEdit: boolean
  hasText: boolean
  /** A tone is being applied now. */
  busy: boolean
  /** The draft is being submitted, so it must not change. */
  submitting: boolean
  onApply: (tone: string) => Promise<void>
}) {
  const credits = useAiStep("annual.refine")
  const [selectedTone, setSelectedTone] = useState("")

  const choose = (tone: string) => {
    setSelectedTone(tone)
    void onApply(tone)
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[#4040c8]" />
        <h3 className="text-sm font-bold text-[#1A1D2E]">Adjust Tone</h3>
      </div>
      <p className="text-xs text-slate-500">Rewrite the draft in a different style using AI.</p>
      <AiCreditsReason step="annual.refine" className="mb-2" />
      <div className="space-y-2">
        {TONE_OPTIONS.map((tone) => (
          <button
            key={tone.value}
            type="button"
            onClick={() => choose(tone.value)}
            disabled={!canEdit || !hasText || busy || submitting || credits.blocked}
            className={cn(
              "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              selectedTone === tone.value ? "border-[#4040c8] bg-[#4040c8]/5" : "border-slate-200 hover:bg-slate-50",
            )}
          >
            <span>
              <span className="block text-sm font-semibold text-[#1A1D2E]">{tone.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{tone.description}</span>
            </span>
            {busy && selectedTone === tone.value && (
              <Loader2 className="ml-auto mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#4040c8]" />
            )}
          </button>
        ))}
      </div>
    </section>
  )
}

/** "Submission Checklist", with the same three ticks as the department's draft page. */
function SubmissionChecklist({ session }: { session: Session }) {
  const items = [
    { label: "All questions answered", done: allQuestionsAnswered(session) },
    { label: "Draft generated", done: !!draftContent(session) },
    {
      // Ticked once someone changed the draft by hand, not merely because text exists.
      label: "Content reviewed",
      done: session.draft_content != null && session.draft_content !== session.ai_generated_draft,
    },
  ]
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-bold text-[#1A1D2E]">Submission Checklist</h3>
      <ul className="space-y-2.5 text-sm">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <CheckCircle2 className={cn("h-4 w-4 shrink-0", item.done ? "text-emerald-500" : "text-slate-300")} />
            <span className={item.done ? "text-slate-700" : "text-slate-400"}>{item.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
