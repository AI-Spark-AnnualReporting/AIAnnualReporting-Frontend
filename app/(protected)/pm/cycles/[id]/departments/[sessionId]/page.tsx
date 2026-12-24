"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useAnswerEdits, useDraftWriter } from "@/hooks/useDepartmentWorkspace"
import { useHODSession } from "@/hooks/useHod"
import { useSession } from "@/hooks/useSessions"
import { AnswersStep } from "@/components/pm/departments/AnswersStep"
import { AnswersToolbar } from "@/components/pm/departments/AnswersToolbar"
import { DraftStep } from "@/components/pm/departments/DraftStep"
import { HeadingsStep } from "@/components/pm/departments/HeadingsStep"
import { FactsStep, factsReadSinceApproval } from "@/components/pm/departments/FactsStep"
import { QuestionsStep } from "@/components/pm/departments/QuestionsStep"
import { SparkOnly } from "@/components/pm/departments/SparkOnly"
import { StepTimeline } from "@/components/pm/departments/StepTimeline"
import { WorkspaceBar, WorkspaceButton, WorkspaceTop } from "@/components/pm/departments/WorkspaceBar"
import { EmptyState } from "@/components/ui/empty-state"
import { PageLoader } from "@/components/ui/spinner"
import type { HODSession } from "@/lib/api/hod"
import {
  finishedSteps,
  isNotApplicable,
  nextMissingIndex,
  readStep,
  startingStep,
  type WorkspaceStep,
} from "@/lib/departmentWorkspace"
import { canEditSession, isOutlineStale } from "@/lib/session"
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
  // The spot in the pinned header where the Draft step puts its buttons.
  const [draftActionsSlot, setDraftActionsSlot] = useState<HTMLDivElement | null>(null)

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
  // Every way forward from the answers goes through the headings, as on the
  // department's own page. Answers are saved first, so the headings use them.
  const openHeadings = async () => {
    const saved = await edits.commitAll()
    if (saved) goTo("headings")
  }

  const departmentName = session.department_name
  const assignee = leadSession.users?.full_name
  const someoneElse = !!assignee && !!leadSession.user_id && leadSession.user_id !== user?.user_id
  // On the Answers step these buttons sit in the pinned toolbar instead.
  const showAnswerBar = canEditSession(session.status) && step === "questions"

  const showQuestions = step === "questions" || isReviewing
  // The Answers step's buttons sit in the pinned area, so they stay in view.
  const showToolbar = !isReviewing && step === "answers" && questions.length > 0
  const canEdit = canEditSession(session.status)
  const header = (
    <>
      <div className="mb-3 flex items-center gap-2">
        <Link
          href={`/pm/cycles/${cycleId}/departments`}
          aria-label="Back to departments"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/60"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-0 truncate text-lg font-extrabold text-[#1A1D2E]">{departmentName}</h1>
        <p className="min-w-0 truncate text-sm text-slate-500">
          · {leadSession.reporting_cycles?.cycle_name}
          {someoneElse && ` · Assigned to ${assignee}`}
        </p>
      </div>

      <StepTimeline
        current={showQuestions ? "questions" : step}
        done={finishedSteps(
          leadSession.status, missing, questions.length, factsReadSinceApproval(leadSession),
          !!session.outline_generated_at && !isOutlineStale(session),
        )}
        // The questions must be settled before anything after them can start.
        locked={isReviewing ? ["answers", "headings", "draft", "facts"] : []}
        counts={{
          questions: `${approvedCount}/${leadQuestions.length}`,
          answers: isReviewing ? undefined : `${questions.length - missing}/${questions.length}`,
        }}
        onSelect={goTo}
      />
    </>
  )

  return (
    <div className="pb-6">
      {!showQuestions && (
        <WorkspaceTop>
          {header}
          {showToolbar && (
            <AnswersToolbar
              session={session}
              questions={questions}
              canEdit={canEdit}
              saveAnswers={edits.commitAll}
              draftButtons={
                <DraftButtons
                  missing={missing}
                  hasAnswers={hasAnswers}
                  onOpenHeadings={() => void openHeadings()}
                  onNextMissing={goToNextMissing}
                />
              }
            />
          )}
          {!isReviewing && step === "draft" && (
            <div ref={setDraftActionsSlot} className="mt-3 flex flex-wrap items-center justify-end gap-2" />
          )}
        </WorkspaceTop>
      )}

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
          questions={questions}
          edits={edits}
          index={shownIndex}
          onIndexChange={setIndex}
        />
      )}
      {!isReviewing && step === "headings" && (
        <HeadingsStep session={session} hasAnswers={hasAnswers} onOpenDraft={() => goTo("draft")} />
      )}
      {!isReviewing && step === "draft" && (
        <DraftStep
          actionsSlot={draftActionsSlot}
          assignedToSomeoneElse={someoneElse}
          session={session}
          hasAnswers={hasAnswers}
          writer={writer}
          onOpenHeadings={() => goTo("headings")}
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
            onClick={() => void openHeadings()}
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

/** The toolbar's end on the Answers step: "Go to next missing" (only when some
 *  are missing) and "Next: Headings", which saves every answer first. */
function DraftButtons({
  missing, hasAnswers, onOpenHeadings, onNextMissing,
}: {
  missing: number
  hasAnswers: boolean
  onOpenHeadings: () => void
  onNextMissing: () => void
}) {
  return (
    <>
      {missing > 0 && (
        <WorkspaceButton onClick={onNextMissing} title="Go to next missing answer">
          {missing} missing · Go to next
        </WorkspaceButton>
      )}
      <WorkspaceButton
        tone="primary"
        onClick={onOpenHeadings}
        disabled={!hasAnswers}
        title={hasAnswers ? undefined : "Answer at least one question first"}
      >
        Next: Headings <ArrowRight className="h-3.5 w-3.5" />
      </WorkspaceButton>
    </>
  )
}
