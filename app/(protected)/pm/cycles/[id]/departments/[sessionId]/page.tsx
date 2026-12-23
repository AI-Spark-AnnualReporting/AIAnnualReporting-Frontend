"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useAnswerEdits, useDraftWriter } from "@/hooks/useDepartmentWorkspace"
import { useHODSession } from "@/hooks/useHod"
import { useSession } from "@/hooks/useSessions"
import { AnswersStep } from "@/components/pm/departments/AnswersStep"
import { DraftStep } from "@/components/pm/departments/DraftStep"
import { FactsStep } from "@/components/pm/departments/FactsStep"
import { QuestionsStep } from "@/components/pm/departments/QuestionsStep"
import { SparkOnly } from "@/components/pm/departments/SparkOnly"
import { WorkspaceBar, WorkspaceButton, WorkspaceTop } from "@/components/pm/departments/WorkspaceBar"
import { EmptyState } from "@/components/ui/empty-state"
import { PageLoader } from "@/components/ui/spinner"
import type { HODSession } from "@/lib/api/hod"
import {
  isNotApplicable,
  nextMissingIndex,
  readStep,
  startingStep,
  type WorkspaceStep,
} from "@/lib/departmentWorkspace"
import { canEditSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import type { Session } from "@/types"

export default function DepartmentPage() {
  const { id, sessionId } = useParams<{ id: string; sessionId: string }>()
  return (
    <SparkOnly cycleId={id}>
      <Suspense fallback={<PageLoader />}>
        <LoadDepartment cycleId={id} sessionId={sessionId} />
      </Suspense>
    </SparkOnly>
  )
}

/** Sorted copy, in the order the questions are asked. */
function inOrder<T extends { order: number }>(questions: T[] | undefined): T[] {
  return [...(questions ?? [])].sort((a, b) => a.order - b.order)
}

/** A text that changes when the fixed questions or the status change. */
function questionsVersion(session: HODSession | undefined): string {
  if (!session || session.status === "hod_curation") return "reviewing"
  const texts = session.questions.map((q) => `${q.question_id}:${q.question}`)
  return [session.status, ...texts].join("|")
}

function LoadDepartment({ cycleId, sessionId }: { cycleId: string; sessionId: string }) {
  const lead = useHODSession(sessionId)
  const answering = useSession(sessionId)
  const qc = useQueryClient()

  // The questions and the answers come from two requests. Adding or uploading
  // questions reloads the first only, so reload the second when they change.
  const version = questionsVersion(lead.data)
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ["session", sessionId], exact: true })
  }, [version, sessionId, qc])

  if (lead.isLoading || answering.isLoading) return <PageLoader />
  const session = answering.data?.session
  if (!lead.data || !session || lead.data.cycle_id !== cycleId) {
    return (
      <EmptyState
        title="Couldn't load this department"
        description="It may have been removed from the cycle."
        action={
          <Link href={`/pm/cycles/${cycleId}/departments`} className="text-sm font-bold text-[#4040c8]">
            Back to departments
          </Link>
        }
      />
    )
  }
  return (
    <Department
      cycleId={cycleId}
      leadSession={lead.data}
      session={session}
      refetchLead={lead.refetch}
    />
  )
}

function Department({
  cycleId, leadSession, session, refetchLead,
}: {
  cycleId: string
  leadSession: HODSession
  session: Session
  refetchLead: () => Promise<unknown>
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const edits = useAnswerEdits(session.session_id, session)
  const [index, setIndex] = useState(0)

  const leadQuestions = useMemo(() => inOrder(leadSession.questions), [leadSession.questions])
  const questions = useMemo(() => inOrder(session.questions), [session.questions])
  const checkFacts = useCallback(() => void refetchLead(), [refetchLead])

  const isReviewing = leadSession.status === "assigned" || leadSession.status === "hod_curation"
  const step = readStep(searchParams.get("step")) ?? startingStep(leadSession.status)
  const goTo = (next: WorkspaceStep) => router.replace(`${pathname}?step=${next}`, { scroll: false })

  const answers = questions.map((question) => edits.answerOf(question.question_id))
  const missing = answers.filter((answer) => !answer.trim()).length
  const hasAnswers = answers.some((answer) => answer.trim() && !isNotApplicable(answer))
  const writer = useDraftWriter(session, hasAnswers, edits.commitAll)
  const approvedCount = isReviewing
    ? leadQuestions.filter((question) => question.review_status === "approved").length
    : leadQuestions.length
  // Upload can shorten the list, so the open question may no longer exist.
  const shownIndex = Math.min(index, Math.max(0, questions.length - 1))

  const goToNextMissing = () => {
    const from = step === "answers" ? shownIndex : -1
    const next = nextMissingIndex(answers, from)
    if (next !== null) setIndex(next)
    goTo("answers")
  }
  const openDraft = () => {
    goTo("draft")
    if (!writer.draftExists && writer.canWrite) void writer.write()
  }

  const departmentName = session.department_name
  const assignee = leadSession.users?.full_name
  const someoneElse = !!assignee && !!leadSession.user_id && leadSession.user_id !== user?.user_id
  const showAnswerBar =
    canEditSession(session.status) && (step === "questions" || step === "answers")

  const showQuestions = step === "questions" || isReviewing
  const header = (
    <>
      <div className="mb-4 flex items-start gap-3">
        <Link
          href={`/pm/cycles/${cycleId}/departments`}
          aria-label="Back to departments"
          className="mt-0.5 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold text-[#1A1D2E]">{departmentName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {leadSession.reporting_cycles?.cycle_name}
            {someoneElse && ` · Assigned to ${assignee}`}
          </p>
        </div>
      </div>

      <StepPills
        step={step}
        onSelect={goTo}
        labels={{
          questions: `Questions ${approvedCount}/${leadQuestions.length}`,
          answers: isReviewing ? "Answers" : `Answers ${questions.length - missing}/${questions.length}`,
          draft: "Draft",
          facts: "Facts",
        }}
        // The questions must be settled before anything after them can start.
        lockedAfterQuestions={isReviewing}
      />
    </>
  )

  return (
    <div className="pb-6">
      {!showQuestions && <WorkspaceTop>{header}</WorkspaceTop>}

      {showQuestions && (
        <QuestionsStep
          header={header}
          session={leadSession}
          questions={leadQuestions}
          departmentName={departmentName}
          onAnswering={() => goTo("answers")}
        />
      )}
      {!isReviewing && step === "answers" && (
        <AnswersStep
          session={session}
          hodSession={leadSession}
          questions={questions}
          edits={edits}
          index={shownIndex}
          onIndexChange={setIndex}
        />
      )}
      {!isReviewing && step === "draft" && (
        <DraftStep
          session={session}
          hasAnswers={hasAnswers}
          writer={writer}
          onApproved={() => goTo("facts")}
        />
      )}
      {!isReviewing && step === "facts" && <FactsStep session={leadSession} onRefetch={checkFacts} />}

      {!isReviewing && showAnswerBar && questions.length > 0 && (
        <WorkspaceBar
          message={
            missing === 0
              ? "Every question has an answer."
              : `${missing} ${missing === 1 ? "answer is" : "answers are"} missing.`
          }
        >
          <WorkspaceButton
            tone={missing === 0 ? "primary" : "plain"}
            onClick={openDraft}
            disabled={!hasAnswers}
            title={hasAnswers ? undefined : "Answer at least one question first"}
          >
            {writer.draftExists ? "Open draft" : missing === 0 ? "Write draft" : "Write draft anyway"}
          </WorkspaceButton>
          {missing > 0 && (
            <WorkspaceButton tone="primary" onClick={goToNextMissing}>
              Go to next missing answer
            </WorkspaceButton>
          )}
        </WorkspaceBar>
      )}
    </div>
  )
}

function StepPills({
  step, labels, lockedAfterQuestions, onSelect,
}: {
  step: WorkspaceStep
  labels: Record<WorkspaceStep, string>
  lockedAfterQuestions: boolean
  onSelect: (step: WorkspaceStep) => void
}) {
  const shown = lockedAfterQuestions ? "questions" : step
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Steps">
      {(Object.keys(labels) as WorkspaceStep[]).map((name) => (
        <button
          key={name}
          type="button"
          aria-current={shown === name ? "step" : undefined}
          disabled={lockedAfterQuestions && name !== "questions"}
          onClick={() => onSelect(name)}
          className={cn(
            "rounded-full border px-4 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
            shown === name
              ? "border-[#4040c8] bg-[#4040c8] text-white"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
          )}
        >
          {labels[name]}
        </button>
      ))}
    </div>
  )
}
