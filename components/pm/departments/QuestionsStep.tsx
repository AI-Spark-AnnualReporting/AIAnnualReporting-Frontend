"use client"

import { useState } from "react"
import { Check, Loader2, Pencil, RotateCcw, Trash2, X } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import {
  useAddQuestion,
  useApproveAll,
  useApproveClientShare,
  useAssignSession,
  useDeptClientShare,
  useRemoveQuestion,
  useReviewQuestion,
} from "@/hooks/useHod"
import { useFollowClientReply, useRefreshDepartment, useReloadAfterQuestionEdits } from "@/hooks/useDepartmentWorkspace"
import { DepartmentShareBanner, DepartmentShareButton } from "@/components/hod/DepartmentClientShare"
import { AddQuestionAfterAssign } from "@/components/hod/AddQuestionAfterAssign"
import { UploadQuestions } from "@/components/hod/UploadQuestions"
import { AddQuestionCard, type NewQuestionInput } from "@/components/pm/AddQuestionCard"
import { DepartmentHistoryButton } from "@/components/pm/KickoffHistoryPanel"
import { FromDocumentTag, QuestionBody, QuestionTag } from "@/components/ui/question-text"
import { WorkspaceBar, WorkspaceButton, WorkspaceTop } from "@/components/pm/departments/WorkspaceBar"
import type { DepartmentShare, HODQuestion, HODSession } from "@/lib/api/hod"
import { questionLabel, questionStage, type QuestionStage } from "@/lib/departmentWorkspace"
import { dirOf } from "@/lib/lang"
import { QUESTION_PLACEHOLDER, TOPIC_PLACEHOLDER, joinQuestion, splitQuestion } from "@/lib/questionText"
import { cn } from "@/lib/utils"

interface QuestionsStepProps {
  /** The title and step pills. They stay at the top together with the buttons. */
  header: React.ReactNode
  session: HODSession
  questions: HODQuestion[]
  departmentName: string
  /** Called once the questions are fixed and answering can start. */
  onAnswering: () => void
}

/** Step 1. The questions can change until answering starts; after that the PM
 *  can only add to them. */
export function QuestionsStep(props: QuestionsStepProps) {
  if (props.session.status === "assigned") {
    return (
      <>
        <WorkspaceTop>{props.header}</WorkspaceTop>
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          This department has no questions yet. They appear here once they are generated on the cycle page.
        </p>
      </>
    )
  }
  if (props.session.status === "hod_curation") return <ReviewQuestions {...props} />
  return <FixedQuestions {...props} />
}

function StepHeading({ header, children }: { header: React.ReactNode; children?: React.ReactNode }) {
  return (
    <WorkspaceTop>
      {header}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-600">
          Approve the questions this department should answer.
        </p>
        {/* The shared buttons come in different sizes; make them one height here. */}
        <div className="flex flex-wrap items-center gap-2 [&>button]:h-9 [&>button]:rounded-lg [&>button]:px-3.5 [&>button]:text-xs [&>button]:font-bold">
          {children}
        </div>
      </div>
    </WorkspaceTop>
  )
}

/** What the bottom bar says while the questions are being checked. */
function reviewMessage(pending: number, approved: number, share: DepartmentShare | null): string {
  if (share?.status === "pending") return "Waiting for the client's answers."
  if (share && approved === 0) return "The client rejected every question. Send it back to them, or add a question."
  if (share) return "The client has replied. Continue to see their answers."
  if (pending > 0) return `${pending} ${pending === 1 ? "question is" : "questions are"} not approved yet.`
  if (approved === 0) return "Approve at least one question."
  return "All questions are checked. Send them to the client."
}

/** Why the questions can't go to the client yet, or undefined when they can. */
function sendBlockedReason(pending: number, approved: number): string | undefined {
  if (pending > 0) return "Approve or reject every question first"
  if (approved === 0) return "Approve at least one question to send"
  return undefined
}

function ReviewQuestions({ header, session, questions, departmentName, onAnswering }: QuestionsStepProps) {
  const id = session.session_id
  const { user } = useAuth()
  const approveAll = useApproveAll(id)
  const addQuestion = useAddQuestion(id)
  const assign = useAssignSession(id)
  const client = useDeptClientShare(id)
  const acceptAnswers = useApproveClientShare(id)
  const refresh = useRefreshDepartment(id)
  const isStarting = acceptAnswers.isPending || assign.isPending
  useReloadAfterQuestionEdits(id)

  const share = client.data?.share ?? null
  const pending = questions.filter((q) => (q.review_status || "pending") === "pending").length
  const approved = questions.filter((q) => q.review_status === "approved").length

  // The same rules as the lead's page: nothing is offered until the client step
  // is known, and only the client changes the questions once they are sent.
  const unknown = client.isLoading || client.isError
  const locked = unknown || !!share
  const clientReplied = share?.status === "responded"
  const clientDone = share?.status === "approved"
  const needsClient = !unknown && (!!client.data?.required || !!share) && !clientReplied && !clientDone
  const stage = questionStage(!unknown, !!client.data?.required, share?.status ?? null)
  const canStart = !unknown && !needsClient && pending === 0 && approved > 0
  // Normally the server opens the answers when the client replies. These are
  // for the times it can't: nothing left to answer, or the move failed.
  const nothingToAnswer = clientReplied && approved === 0
  useFollowClientReply(id, clientReplied || clientDone, client.dataUpdatedAt)

  /** Accept the client's answers if they are still waiting, then start answering. */
  const startAnswering = async () => {
    if (!user) return
    try {
      if (clientReplied) await acceptAnswers.mutateAsync()
      await assign.mutateAsync({ user_id: user.user_id })
      onAnswering()
    } catch {
      // The message is already on screen. The server may have opened the
      // answers in the meantime, so load where the department is now.
      await refresh()
    }
  }
  const add = ({ topic, text }: NewQuestionInput) => {
    addQuestion.mutate(joinQuestion(topic, text))
  }

  return (
    <>
      <StepHeading header={header}>
        <DepartmentHistoryButton sessionId={id} title={`${departmentName} questions`} />
        {(needsClient || nothingToAnswer) && (
          <DepartmentShareButton
            sessionId={id}
            departmentName={departmentName}
            share={share}
            suggestedEmail={client.data?.suggested_email}
            nothingToApprove={nothingToAnswer}
            blockedReason={share ? undefined : sendBlockedReason(pending, approved)}
          />
        )}
        {(!locked || nothingToAnswer) && (
          <UploadQuestions
            sessionId={id}
            questions={questions}
            answers={clientReplied ? share?.response?.answers ?? [] : session.answers ?? []}
            afterAssign={false}
            clientReplied={clientReplied}
            deptName={departmentName}
          />
        )}
        {!locked && (
          <WorkspaceButton onClick={() => approveAll.mutate()} disabled={pending === 0}>
            <Check className="h-3.5 w-3.5" /> Approve all
          </WorkspaceButton>
        )}
      </StepHeading>

      {share && <DepartmentShareBanner share={share} />}

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {questions.map((question) => (
          <li key={question.question_id}>
            <QuestionRow sessionId={id} question={question} stage={stage} locked={locked} share={share} />
          </li>
        ))}
      </ul>

      {(!locked || nothingToAnswer) && (
        <div className="mt-3">
          <AddQuestionCard
            title="Add a question"
            description="Something the department should answer that isn't on the list yet."
            withTopic
            withChoices={false}
            questionPlaceholder={QUESTION_PLACEHOLDER}
            onAdd={add}
            saveHint={
              clientReplied
                ? "Added straight away. It goes on the client's link marked New, ready if you send it back."
                : "Added straight away. You can still edit or remove it."
            }
          />
        </div>
      )}

      <WorkspaceBar
        message={
          client.isError
            ? "Couldn't check where the client step is."
            : client.isLoading
              ? "Checking the client step…"
              : reviewMessage(pending, approved, share)
        }
      >
        {client.isError ? (
          <WorkspaceButton onClick={() => client.refetch()}>
            <RotateCcw className="h-3.5 w-3.5" /> Try again
          </WorkspaceButton>
        ) : (
          <WorkspaceButton
            tone="primary"
            onClick={startAnswering}
            disabled={!canStart || isStarting}
            title={needsClient ? "The client has to answer first" : undefined}
          >
            {isStarting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Continue to answers
          </WorkspaceButton>
        )}
      </WorkspaceBar>
    </>
  )
}

const BADGE_STYLE = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-600",
}
// Blue, so it doesn't look like the client's approval.
const SENT_STYLE = "bg-blue-50 text-blue-700"

/** One question: topic, number, text, badge and (while it can change) its buttons. */
function QuestionRow({
  sessionId, question, stage, locked, share = null,
}: {
  sessionId: string
  question: HODQuestion
  stage: QuestionStage
  locked: boolean
  share?: DepartmentShare | null
}) {
  const review = useReviewQuestion(sessionId)
  const remove = useRemoveQuestion(sessionId)
  const [editing, setEditing] = useState(false)

  const questionId = question.question_id
  const status = question.review_status || "pending"
  const label = questionLabel(status, stage)
  const badgeStyle = status === "approved" && stage === "sent" ? SENT_STYLE : BADGE_STYLE[status]
  const { topic, question: text } = splitQuestion(question.question)

  const setStatus = (review_status: "approved" | "rejected") =>
    review.mutate({ questionId, body: { review_status } })
  const saveText = (newText: string) => {
    setEditing(false)
    review.mutate({ questionId, body: { text: newText } })
  }

  return (
    <div dir={dirOf(text)} className="px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
          {question.order}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {topic && <QuestionTag topic={topic} />}
              {question.source === "upload" && <FromDocumentTag />}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {label && (
                <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", badgeStyle)}>
                  {label}
                </span>
              )}
              {!locked && !editing && (
                <>
                  {status !== "approved" && (
                    <WorkspaceButton className="py-1.5" onClick={() => setStatus("approved")}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </WorkspaceButton>
                  )}
                  {status !== "rejected" && (
                    <WorkspaceButton className="py-1.5" onClick={() => setStatus("rejected")}>
                      <X className="h-3.5 w-3.5" /> Reject
                    </WorkspaceButton>
                  )}
                  <WorkspaceButton className="py-1.5" onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </WorkspaceButton>
                  <WorkspaceButton
                    className="py-1.5 hover:bg-rose-50 hover:text-rose-600"
                    onClick={() => remove.mutate(questionId)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </WorkspaceButton>
                </>
              )}
            </div>
          </div>

          {editing && !locked ? (
            <EditQuestion topic={topic ?? ""} text={text} onSave={saveText} onCancel={() => setEditing(false)} />
          ) : (
            <p className={cn("mt-1 text-sm leading-relaxed", status === "rejected" ? "text-slate-400 line-through" : "text-[#1A1D2E]")}>
              <QuestionBody text={text} />
            </p>
          )}

          <ClientReply question={question} share={share} />
        </div>
      </div>
    </div>
  )
}

function EditQuestion({
  topic, text, onSave, onCancel,
}: {
  topic: string
  text: string
  onSave: (text: string) => void
  onCancel: () => void
}) {
  const [newTopic, setNewTopic] = useState(topic)
  const [newText, setNewText] = useState(text)
  return (
    <div className="mt-2 space-y-2">
      <input
        value={newTopic}
        onChange={(event) => setNewTopic(event.target.value)}
        placeholder={TOPIC_PLACEHOLDER}
        aria-label="Topic"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#1A1D2E] outline-none focus:border-[#4040c8]"
      />
      <textarea
        value={newText}
        onChange={(event) => setNewText(event.target.value)}
        rows={3}
        autoFocus
        placeholder={QUESTION_PLACEHOLDER}
        aria-label="Question"
        className="w-full resize-y rounded-lg border border-slate-200 p-3 text-sm text-[#1A1D2E] outline-none focus:border-[#4040c8]"
      />
      <div className="flex justify-end gap-2">
        <WorkspaceButton onClick={onCancel}>Cancel</WorkspaceButton>
        <WorkspaceButton tone="primary" disabled={!newText.trim()} onClick={() => onSave(joinQuestion(newTopic, newText))}>
          Save
        </WorkspaceButton>
      </div>
    </div>
  )
}

/** What the client did with this question, once they have replied. */
function ClientReply({ question, share }: { question: HODQuestion; share: DepartmentShare | null }) {
  const replied = !!share && share.status !== "pending"
  const rejected = (share?.response?.rejected_question_ids ?? []).includes(question.question_id)
  const answer = share?.response?.answers?.find((a) => a.question_id === question.question_id)?.answer
  return (
    <>
      {replied && rejected && (
        <p className="mt-1.5 text-xs font-semibold text-rose-600">Rejected by the client</p>
      )}
      {replied && !rejected && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <p className="text-[11px] font-bold text-slate-500">Client&apos;s answer</p>
          <p dir={dirOf(answer ?? "")} className="mt-0.5 whitespace-pre-line text-sm text-slate-700">
            {answer?.trim() || "No answer from the client"}
          </p>
        </div>
      )}
      {question.added_by === "client" && (
        <p className="mt-1.5 text-xs font-semibold text-[#4040c8]">Added by the client</p>
      )}
      {question.added_by !== "client" && question.edited_by === "client" && (
        <p className="mt-1.5 text-xs font-semibold text-[#4040c8]">Reworded by the client</p>
      )}
    </>
  )
}

/** After answering has started: read only, but questions can still be added. */
function FixedQuestions({ header, session, questions, departmentName }: QuestionsStepProps) {
  const id = session.session_id
  const canAdd = session.status !== "approved"
  return (
    <>
      <StepHeading header={header}>
        <DepartmentHistoryButton sessionId={id} title={`${departmentName} questions`} />
        {canAdd && (
          <UploadQuestions
            sessionId={id}
            questions={questions}
            answers={session.answers ?? []}
            afterAssign
            deptName={departmentName}
          />
        )}
      </StepHeading>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {questions.map((question) => (
          <li key={question.question_id}>
            <QuestionRow sessionId={id} question={{ ...question, review_status: question.review_status || "approved" }} stage="done" locked />
          </li>
        ))}
      </ul>
      {canAdd && (
        <AddQuestionAfterAssign
          sessionId={id}
          deptName={departmentName}
          submitted={session.status === "submitted"}
        />
      )}
    </>
  )
}
