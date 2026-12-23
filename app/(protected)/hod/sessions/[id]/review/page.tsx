"use client"

import { useAiStep } from "@/hooks/useAiStep"
import { useEffect, useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { useHODSession, useReviewAnswers } from "@/hooks/useHod"
import { draftContent } from "@/lib/session"
import { PageLoader } from "@/components/ui/spinner"
import { ProsePreview } from "@/components/ui/prose-preview"
import { QuestionText } from "@/components/ui/question-text"
import { dirOf } from "@/lib/lang"
import { ArrowLeft, Check, Send, X, Loader2, Info, CircleSlash, FileText, ListChecks, ListTree } from "lucide-react"
import { ClaimLine } from "@/components/report/ClaimLine"
import { cn } from "@/lib/utils"
import { AddQuestionAfterAssign } from "@/components/hod/AddQuestionAfterAssign"
import { UploadQuestions } from "@/components/hod/UploadQuestions"
import { useAuth } from "@/contexts/AuthContext"

const isNA = (a: string) => a.trim().toUpperCase().startsWith("N/A")

// After approval the facts are read in the background (10-30 s). The page
// checks for them this often, and stops after FACTS_WAIT_MS: a read that
// failed reaches the lead as a notification they can click to retry.
const FACTS_POLL_MS = 4_000
const FACTS_WAIT_MS = 3 * 60_000

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  assigned: { label: "Awaiting kickoff", cls: "bg-slate-100 text-slate-600" },
  not_started: { label: "Awaiting start", cls: "bg-slate-100 text-slate-600" },
  in_progress: { label: "In progress", cls: "bg-blue-50 text-blue-600" },
  submitted: { label: "Submitted — awaiting your review", cls: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
  reopened: { label: "Sent back for changes", cls: "bg-rose-50 text-rose-600" },
}

// Footer note shown when there is nothing for the HOD to action (any status but
// "submitted"). Keeps the page read-only while explaining what stage the cycle is at.
const VIEW_ONLY_NOTE: Record<string, string> = {
  approved: "You’ve approved this submission — it’s included in the report.",
  reopened: "You sent this back — waiting for the team member to resubmit.",
  in_progress: "Your team member is still working on their answers.",
  not_started: "Assigned to your team member — they haven’t started answering yet.",
  assigned: "Waiting for the Project Manager to start this cycle.",
}

export default function HODReviewPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: session, isLoading, isError, refetch } = useHODSession(id)
  const review = useReviewAnswers(id)
  const { user: me } = useAuth()
  const isSpark = me?.role === "spark_internal"
  // Approving and sending back both go through an AI step on the server
  // (it reads the answers), so both wait when the company can't afford it.
  const reviewCredits = useAiStep("annual.documents")

  const [sendBackOpen, setSendBackOpen] = useState(false)
  const [notes, setNotes] = useState("")
  const [activeTab, setActiveTab] = useState<"answers" | "draft" | "facts">("answers")
  // Approved but the facts not read yet: check until they are, for a while.
  const factsPending =
    session?.status === "approved" && !session.department_claims_extracted_at
  const [gaveUp, setGaveUp] = useState(false)
  useEffect(() => {
    if (!factsPending) return
    const timer = setInterval(() => void refetch(), FACTS_POLL_MS)
    const stop = setTimeout(() => {
      clearInterval(timer)
      setGaveUp(true)
    }, FACTS_WAIT_MS)
    return () => {
      clearInterval(timer)
      clearTimeout(stop)
    }
  }, [factsPending, refetch])

  const questions = useMemo(
    () => [...(session?.questions || [])].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [session],
  )

  if (isLoading) return <PageLoader />
  if (isError || !session) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm font-semibold text-[#1A1D2E]">Couldn’t load this submission</p>
        <button onClick={() => router.push("/hod/reviews")} className="mt-4 text-xs font-bold text-[#4040c8]">← Back to reviews</button>
      </div>
    )
  }

  const answerFor = (qid: string) => (session.answers || []).find((a) => a.question_id === qid)?.answer ?? ""
  const isSubmitted = session.status === "submitted"
  // After Assign & send and before approval the Lead can still add a question.
  const canAddQuestion = ["not_started", "in_progress", "reopened", "submitted"].includes(session.status)
  const badge = STATUS_BADGE[session.status]
  const dept = session.departments?.department_name || "Department"
  const cycle = session.reporting_cycles?.cycle_name || "Reporting cycle"
  const assignee = session.users?.full_name
  // final_submission ?? draft_content ?? ai_generated_draft — the finalized
  // report the department submitted (empty until the backend returns it / the
  // draft exists, which the Draft tab handles with its own empty state).
  const draft = draftContent(session)
  const facts = session.department_claims ?? []
  // Stamped whenever the read runs, including when it finds nothing — so "no
  // facts in these answers" reads differently from "not read yet".
  const factsRead = !!session.department_claims_extracted_at

  // Stays here and opens Facts: approving is what starts reading them, and
  // the list it used to jump to drops the session once approved.
  const approve = () =>
    review.mutate(
      { action: "approved" },
      {
        onSuccess: () => {
          setActiveTab("facts")
          void refetch()
        },
      },
    )
  const sendBack = () => {
    if (!notes.trim()) return
    review.mutate(
      { action: "reopened", review_notes: notes.trim() },
      { onSuccess: () => router.push("/hod/reviews") },
    )
  }

  return (
    <div className="mx-auto max-w-3xl pb-6">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button onClick={() => router.push(isSubmitted ? "/hod/reviews" : "/hod")} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold text-[#1A1D2E]">{cycle}</h1>
          <p className="truncate text-xs text-slate-500">{dept}{assignee ? ` · ${assignee}` : ""}</p>
        </div>
        {badge && (
          <span className={cn("ml-auto rounded-full px-2.5 py-1 text-[11px] font-semibold", badge.cls)}>
            {badge.label}
          </span>
        )}
      </div>

      {/* Prior feedback (if this was sent back before and resubmitted) */}
      {session.review_notes && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">Your previous note</p>
          <p className="mt-1 text-sm text-amber-800">{session.review_notes}</p>
        </div>
      )}

      {/* Answers | Draft toggle — the HOD reviews the finalized report, not just
          the underlying Q&A. */}
      <div className="mb-4 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
        <button
          onClick={() => setActiveTab("answers")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors",
            activeTab === "answers" ? "bg-[#4040c8] text-white" : "text-slate-500 hover:bg-slate-50",
          )}
        >
          <ListChecks className="h-3.5 w-3.5" /> Answers
        </button>
        <button
          onClick={() => setActiveTab("draft")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors",
            activeTab === "draft" ? "bg-[#4040c8] text-white" : "text-slate-500 hover:bg-slate-50",
          )}
        >
          <FileText className="h-3.5 w-3.5" /> Draft report
        </button>
        <button
          onClick={() => setActiveTab("facts")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors",
            activeTab === "facts" ? "bg-[#4040c8] text-white" : "text-slate-500 hover:bg-slate-50",
          )}
        >
          <ListTree className="h-3.5 w-3.5" /> Facts
        </button>
      </div>

      {/* Read-only Q&A */}
      {activeTab === "answers" && (
      <div className="space-y-3">
        {questions.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">
            No questions on this session.
          </div>
        ) : (
          questions.map((q, idx) => {
            const ans = answerFor(q.question_id)
            const has = !!ans.trim()
            const na = has && isNA(ans)
            return (
              <div key={q.question_id} dir={dirOf(q.question)} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-relaxed text-[#1A1D2E]">
                      <QuestionText text={q.question} stacked />
                    </p>
                    {na ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-700">
                        <Info className="h-3.5 w-3.5" /> Marked not applicable
                      </p>
                    ) : has ? (
                      <ProsePreview
                        content={ans}
                        className="mt-2 rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-700"
                      />
                    ) : (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-400">
                        <CircleSlash className="h-3.5 w-3.5" /> No answer provided
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
      )}

      {/* Draft report — the finalized submission, via the shared ProsePreview
          (HTML sanitized, markdown tables normalized, RTL for Arabic). */}
      {activeTab === "draft" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          {draft.trim() ? (
            <ProsePreview
              content={draft}
              dir={session.reporting_cycles?.content_language === "arabic" ? "rtl" : "ltr"}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <FileText className="h-6 w-6 text-slate-300" />
              <p className="text-sm font-semibold text-slate-500">No draft to show yet</p>
              <p className="max-w-xs text-xs text-slate-400">
                The department&apos;s finalized report will appear here once it&apos;s submitted.
              </p>
            </div>
          )}
        </div>
      )}

      {/* What this department stated, read out of its own answers. Scoped to
          this session, so an HOD only ever sees their own department's figures
          — comparing figures BETWEEN departments is the PM's job. */}
      {activeTab === "facts" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          {facts.length > 0 ? (
            <div className="space-y-4">
              {facts.map((claim) => (
                <ClaimLine key={claim.id} claim={claim} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              {factsPending && !gaveUp ? (
                <Loader2 className="h-6 w-6 animate-spin text-[#4040c8]" />
              ) : (
                <ListTree className="h-6 w-6 text-slate-300" />
              )}
              <p className="text-sm font-semibold text-slate-500">
                {factsRead
                  ? "No facts found"
                  : factsPending
                    ? gaveUp
                      ? "Still reading the facts"
                      : "Reading the facts from the answers…"
                    : "Not read yet"}
              </p>
              <p className="max-w-sm text-xs text-slate-400">
                {factsRead
                  ? "This department's answers don't state any facts — they were left blank, or describe what should be reported rather than what happened."
                  : factsPending
                    ? gaveUp
                      ? "This is taking longer than usual. Reload the page in a minute. If reading fails, you'll get a notification to try again."
                      : "This takes up to half a minute. They'll appear here by themselves."
                    : "The facts are read from the answers once you approve this submission."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Still before approval: the Lead may add a question. That sends the
          answers back with the draft cleared (plan: hod-add-question-after-assign). */}
      {canAddQuestion && activeTab === "answers" && (
        <div className="mb-6">
          {/* Spark only: swap questions or replace them all from a file (plan: hod-question-upload). */}
          {isSpark && (
            <div className="mb-3 flex justify-end">
              <UploadQuestions
                sessionId={session.session_id}
                questions={session.questions || []}
                answers={session.answers ?? []}
                afterAssign
                deptName={dept}
              />
            </div>
          )}
          <AddQuestionAfterAssign sessionId={session.session_id} deptName={dept} submitted={isSubmitted} />
        </div>
      )}

      {/* Action bar */}
      {isSubmitted ? (
        <div className="fixed bottom-6 left-1/2 z-20 w-[min(48rem,calc(100%-3rem))] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <p className={`text-xs font-semibold ${reviewCredits.reason ? "text-amber-700" : "text-slate-600"}`}>
              {reviewCredits.reason ?? "Approve to include this in the report, or send it back for changes."}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSendBackOpen(true)}
                disabled={review.isPending || reviewCredits.blocked}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> Send back
              </button>
              <button
                onClick={approve}
                disabled={review.isPending || reviewCredits.blocked}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                {review.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Approve
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-500">
          {VIEW_ONLY_NOTE[session.status] ?? "You sent this back — waiting for the team member to resubmit."}
        </div>
      )}

      {/* Send-back modal */}
      {sendBackOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setSendBackOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[#1A1D2E]">Send back for changes</h2>
                <p className="mt-1 text-xs text-slate-500">Tell {assignee || "the team member"} what needs fixing — they’ll be able to edit and resubmit.</p>
              </div>
              <button onClick={() => setSendBackOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              autoFocus
              placeholder="e.g. Please add the FY2026 figures to questions 3 and 5…"
              className="mt-4 w-full resize-y rounded-lg border border-slate-200 p-3 text-sm text-[#1A1D2E] outline-none focus:border-[#4040c8] focus:ring-2 focus:ring-[#4040c8]/20"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setSendBackOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button
                onClick={sendBack}
                disabled={!notes.trim() || review.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                {review.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send back
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
