"use client"

import { EventTime } from "@/components/ui/event-time"
import { use, useState } from "react"
import { usePMSession } from "@/hooks/useSessions"
import { PageLoader } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/ui/status-badge"
import { EmptyState } from "@/components/ui/empty-state"
import {
  ArrowLeft, RotateCcw, FileText,
  CheckCircle2, Clock, Sparkles, Info, ChevronDown, CircleSlash,
} from "lucide-react"
import Link from "next/link"
import { ProsePreview } from "@/components/ui/prose-preview"
import { QuestionText } from "@/components/ui/question-text"
import { dirOf } from "@/lib/lang"
import { cn } from "@/lib/utils"

// A department user can mark a question "Not Applicable" — it's saved as an
// answer string that starts with "N/A".
const isNA = (answer: string) => answer.startsWith("N/A")

export default function SessionReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, isLoading, refetch } = usePMSession(id)

  const [activeTab, setActiveTab] = useState<"answers" | "draft">("answers")
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggleExpanded = (qId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(qId)) next.delete(qId)
      else next.add(qId)
      return next
    })

  if (isLoading) return <PageLoader />

  const session = data?.session

  if (!session) {
    return (
      <EmptyState
        icon={FileText}
        title="Session not found"
        description="We couldn't load this session — it may be a temporary issue. Try again, or head back to your pending reviews."
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => refetch()}>
              Retry
            </Button>
            <Link href="/pm/reviews">
              <Button>Back to Pending Reviews</Button>
            </Link>
          </div>
        }
      />
    )
  }

  const isSubmitted = session.status === "submitted"
  const isApproved  = session.status === "approved"
  const isReopened  = session.status === "reopened"

  /* ── Status workflow banner ─────────────────────────────────────────────── */
  const WorkflowStep = ({
    icon: Icon, label, active, done,
  }: { icon: React.ElementType; label: string; active?: boolean; done?: boolean }) => (
    <div className={cn(
      "flex flex-col items-center gap-1 text-center",
      done   ? "text-green-600" :
      active ? "text-primary"   : "text-muted-foreground"
    )}>
      <div className={cn(
        "flex h-8 w-8 items-center justify-center rounded-full border-2",
        done   ? "bg-green-100 border-green-500" :
        active ? "bg-primary/10 border-primary"  : "border-muted-foreground/30"
      )}>
        <Icon className="h-4 w-4" />
      </div>
      <span className="text-xs font-medium whitespace-nowrap">{label}</span>
    </div>
  )

  const WorkflowConnector = ({ done }: { done?: boolean }) => (
    <div className={cn("h-0.5 flex-1 mt-4", done ? "bg-green-400" : "bg-muted")} />
  )

  return (
    <div className="space-y-6 max-w-5xl">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/pm">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="font-semibold text-lg">
              Review — {session.department_name}
            </h1>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <StatusBadge status={session.status} variant="session" />
              <span className="text-sm text-muted-foreground">
                Progress: {session.progress_percentage}%
              </span>
              {session.submitted_at && (
                <span className="text-sm text-muted-foreground">
                  Submitted <EventTime value={session.submitted_at} inSentence />
                </span>
              )}
            </div>
          </div>
        </div>

        {/* The Department Lead approves or sends back. The PM only reads. */}
        {isSubmitted && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700">
              <Clock className="h-4 w-4" /> Waiting for the Department Lead&apos;s review
            </span>
          </div>
        )}

        {/* Read-only state badges when finalized */}
        {isApproved && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1.5 text-sm font-medium text-green-700">
              <CheckCircle2 className="h-4 w-4" /> Approved — included in final report
            </span>
          </div>
        )}
        {isReopened && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1.5 text-sm font-medium text-orange-700">
              <Clock className="h-4 w-4" /> Waiting for department to revise and resubmit
            </span>
          </div>
        )}
      </div>

      {/* ── Workflow pipeline ── */}
      <div className="rounded-xl border bg-card px-6 py-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-4">
          Review Workflow
        </p>
        <div className="flex items-center gap-0">
          <WorkflowStep icon={Sparkles}     label="Submitted" done={isSubmitted || isApproved || isReopened} />
          <WorkflowConnector done={isApproved} />
          <WorkflowStep icon={CheckCircle2} label="Approved"  active={isSubmitted} done={isApproved} />
          <WorkflowConnector done={isApproved} />
          <WorkflowStep icon={FileText}     label="In Report" done={isApproved} />
        </div>
        {isSubmitted && (
          <p className="text-xs text-muted-foreground mt-3">
            The Department Lead approves this submission or sends it back. Once approved, it goes into the final report.
          </p>
        )}
        {isApproved && (
          <p className="text-xs text-green-700 mt-3">
            This submission is approved and will be included when you generate the final report for this cycle.
          </p>
        )}
        {isReopened && session.review_notes && (
          <div className="mt-3 rounded-lg bg-orange-50 border border-orange-200 p-3">
            <p className="text-xs font-semibold text-orange-800">The Department Lead&apos;s feedback:</p>
            <p className="text-xs text-orange-700 mt-0.5">{session.review_notes}</p>
          </div>
        )}
      </div>

      {/* ── Resubmission notice — the feedback the Lead gave on the previous review.
           A submitted session that already carries review_notes was rejected once
           and has now been revised & resubmitted. ── */}
      {isSubmitted && session.review_notes && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <RotateCcw className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-800">
                Resubmitted after the Department Lead asked for changes
              </p>
              <p className="text-xs text-amber-700 mt-1">
                Their previous feedback
                {session.reviewed_at && <> (<EventTime value={session.reviewed_at} />)</>}:
              </p>
              <p className="mt-1.5 text-sm italic text-amber-900">
                &ldquo;{session.review_notes}&rdquo;
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Content Tabs ── */}
      <div className="flex gap-1 border-b">
        {(["answers", "draft"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              "px-4 py-2 text-sm font-medium border-b-2 transition-colors",
              activeTab === tab
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab === "answers" ? "Q&A Answers" : "Draft Content"}
          </button>
        ))}
      </div>

      {/* ── Answers tab ── */}
      {activeTab === "answers" && (
        <div className="space-y-3">
          {session.questions.length === 0 ? (
            <EmptyState icon={FileText} title="No questions" description="No questions for this session." />
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {session.questions.length} questions — click a question to view its answer
                </p>
                <button
                  onClick={() =>
                    setExpanded((prev) =>
                      prev.size === session.questions.length
                        ? new Set()
                        : new Set(session.questions.map((q) => q.question_id))
                    )
                  }
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {expanded.size === session.questions.length ? "Collapse all" : "Expand all"}
                </button>
              </div>

              {session.questions.map((q, idx) => {
                const answer = session.answers?.find((a) => a.question_id === q.question_id)
                const answerText = answer?.answer ?? ""
                const hasAnswer = !!answerText.trim()
                const na = hasAnswer && isNA(answerText)
                const isOpen = expanded.has(q.question_id)
                return (
                  <div key={q.question_id} className="rounded-lg border bg-card overflow-hidden">
                    {/* Collapsible header */}
                    <button
                      onClick={() => toggleExpanded(q.question_id)}
                      dir={dirOf(q.question)}
                      className="w-full flex items-start gap-3 p-4 text-start transition-colors hover:bg-accent/50"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {idx + 1}
                      </span>
                      <p className="flex-1 font-medium text-sm leading-relaxed">
                        <QuestionText text={q.question} stacked />
                      </p>
                      {/* Answer status pill */}
                      {na ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                          <Info className="h-3 w-3" /> N/A
                        </span>
                      ) : hasAnswer ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                          <CheckCircle2 className="h-3 w-3" /> Answered
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          <CircleSlash className="h-3 w-3" /> Not answered
                        </span>
                      )}
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 mt-0.5 text-muted-foreground transition-transform",
                          isOpen && "rotate-180"
                        )}
                      />
                    </button>

                    {/* Collapsible body */}
                    {isOpen && (
                      <div className="px-4 pb-4">
                        {na ? (
                          <div className="ml-9 flex items-center gap-2 rounded-md border border-dashed bg-muted/30 px-4 py-3 text-sm italic text-muted-foreground">
                            <Info className="h-4 w-4 shrink-0" />
                            <span>
                              Not applicable — {answerText.replace(/^N\/A\s*—\s*/, "")}
                            </span>
                          </div>
                        ) : hasAnswer ? (
                          <ProsePreview
                            content={answerText}
                            className="ml-9 rounded-md bg-muted/40 p-4 text-sm leading-relaxed"
                          />
                        ) : (
                          <div className="ml-9 flex items-center gap-2 rounded-md border border-dashed bg-muted/20 px-4 py-3 text-sm italic text-muted-foreground">
                            <CircleSlash className="h-4 w-4 shrink-0" />
                            <span>No answer was provided for this question.</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </div>
      )}

      {/* ── Draft tab ── */}
      {activeTab === "draft" && (
        <div className="rounded-lg border bg-card p-6">
          {(session.final_submission || session.ai_generated_draft) ? (
            // Shared renderer: sanitizes HTML, repairs pipe tables missing their
            // delimiter row, and demotes headings so a draft's "#" can't out-size
            // the page. Replaced a local copy that did none of those.
            <ProsePreview
              content={session.final_submission || session.ai_generated_draft || ""}
            />
          ) : (
            <EmptyState
              icon={FileText}
              title="No draft yet"
              description="The department hasn't generated a draft report."
            />
          )}
        </div>
      )}

      {/* ── Quick stats footer ── */}
      <div className="flex items-center gap-6 rounded-xl border bg-muted/30 px-6 py-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {session.questions.length} questions
        </span>
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {session.answers?.filter(a => a.answer?.trim()).length ?? 0} answered
        </span>
        <span className="flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5" />
          {session.final_submission ? "Draft submitted" : session.ai_generated_draft ? "AI draft only" : "No draft"}
        </span>
      </div>
    </div>
  )
}
