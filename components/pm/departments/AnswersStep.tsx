"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { AskDepartment } from "@/components/pm/departments/AskDepartment"
import { DocumentsCard } from "@/components/pm/departments/DocumentsCard"
import { InsightsCard } from "@/components/pm/departments/InsightsCard"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { QuestionBody } from "@/components/ui/question-text"
import { useSessionDocuments, type AnswerEdits } from "@/hooks/useDepartmentWorkspace"
import { useDeptClientShare } from "@/hooks/useHod"
import type { HODSession } from "@/lib/api/hod"
import { NA_ANSWER, isNotApplicable } from "@/lib/departmentWorkspace"
import { dirOf, languageMismatchWarning } from "@/lib/lang"
import { splitQuestion } from "@/lib/questionText"
import { canEditSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import type { Question, Session } from "@/types"

interface AnswersStepProps {
  session: Session
  hodSession: HODSession
  questions: Question[]
  edits: AnswerEdits
  index: number
  onIndexChange: (index: number) => void
}

/** Step 2. The question list on the left, one answer at a time on the right. */
export function AnswersStep({
  session, hodSession, questions, edits, index, onIndexChange,
}: AnswersStepProps) {
  const canEdit = canEditSession(session.status)
  const current = questions[index]

  if (!current) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        There are no questions to answer yet.
      </p>
    )
  }

  return (
    <>
      <DocumentsCard
        session={session}
        questions={questions}
        canEdit={canEdit}
        saveAnswers={edits.commitAll}
      />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <QuestionList questions={questions} edits={edits} index={index} onSelect={onIndexChange} />
        <div className="min-w-0">
          <AnswerCard
            key={current.question_id}
            session={session}
            hodSession={hodSession}
            questions={questions}
            edits={edits}
            index={index}
            canEdit={canEdit}
            onIndexChange={onIndexChange}
          />
          <InsightsCard session={hodSession} canEdit={canEdit} />
        </div>
      </div>
    </>
  )
}

function QuestionList({
  questions, edits, index, onSelect,
}: {
  questions: Question[]
  edits: AnswerEdits
  index: number
  onSelect: (index: number) => void
}) {
  return (
    <nav aria-label="Questions" className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 lg:max-h-[36rem]">
      {questions.map((question, position) => {
        const done = !!edits.answerOf(question.question_id).trim()
        const { topic, question: text } = splitQuestion(question.question)
        const selected = position === index
        return (
          <button
            key={question.question_id}
            type="button"
            aria-current={selected ? "true" : undefined}
            onClick={() => onSelect(position)}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-start text-sm transition-colors",
              selected ? "bg-[#4040c8]/10 font-bold text-[#4040c8]" : "text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className="min-w-0 truncate" dir="auto">{position + 1}. {topic ?? text}</span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
              )}
            >
              {done ? "Done" : "Missing"}
            </span>
          </button>
        )
      })}
    </nav>
  )
}

function AnswerCard({
  session, hodSession, questions, edits, index, canEdit, onIndexChange,
}: AnswersStepProps & { canEdit: boolean }) {
  const { data: documents } = useSessionDocuments(session.session_id)
  const client = useDeptClientShare(session.session_id)
  const question = questions[index]
  const questionId = question.question_id
  const { topic, question: text } = splitQuestion(question.question)
  const answer = edits.answerOf(questionId)
  const notApplicable = isNotApplicable(answer)
  const languageWarning = notApplicable
    ? null
    : languageMismatchWarning(answer, session.content_language ?? "english")

  // Still exactly what was read from the documents: nobody has checked it yet.
  const stored = session.answers.find((a) => a.question_id === questionId)
  const fromDocuments =
    stored?.extraction_status === "found" && !!answer.trim() && !edits.isDirty(questionId)
  const files = documents?.answer_sources[questionId] ?? []

  // Still word for word what the client typed on their link.
  const clientAnswer = client.data?.share?.response?.answers?.find((a) => a.question_id === questionId)
  const fromClient = !!answer.trim() && clientAnswer?.answer.trim() === answer.trim()

  // At least half the questions need a real answer, as on the department's page.
  const markedCount = questions.filter((q) => isNotApplicable(edits.answerOf(q.question_id))).length
  const canMarkNotApplicable = markedCount < Math.floor(questions.length / 2)

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">
          Question {index + 1} of {questions.length}{topic ? ` · ${topic}` : ""}
        </p>
        <SaveNote
          isSaving={edits.isSaving}
          isDirty={edits.isDirty(questionId)}
          isSaved={!!answer.trim()}
        />
      </div>
      <h2 dir={dirOf(text)} className="mt-2 text-base font-bold leading-relaxed text-[#1A1D2E]">
        <QuestionBody text={text} />
      </h2>

      {fromClient && (
        <p className="mt-3 rounded-lg bg-[#4040c8]/5 px-3 py-2 text-xs font-medium text-[#4040c8]">
          From the client. Check it before you approve.
        </p>
      )}
      {fromDocuments && !fromClient && (
        <p className="mt-3 rounded-lg bg-[#4040c8]/5 px-3 py-2 text-xs font-medium text-[#4040c8]">
          Found in {files.length > 0 ? files.join(", ") : "your documents"}. Check it before you approve.
        </p>
      )}

      <label htmlFor={`answer-${questionId}`} className="mt-4 block text-xs font-bold text-slate-600">
        Answer
      </label>
      <textarea
        id={`answer-${questionId}`}
        value={answer}
        onChange={(event) => edits.change(questionId, event.target.value)}
        onBlur={() => void edits.commit(questionId)}
        disabled={!canEdit || notApplicable}
        rows={8}
        dir="auto"
        placeholder="Type the answer here…"
        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 p-3 text-sm leading-relaxed text-[#1A1D2E] outline-none focus:border-[#4040c8] focus:ring-2 focus:ring-[#4040c8]/20 disabled:bg-slate-50"
      />
      {languageWarning && <p className="mt-1 text-xs text-amber-700">{languageWarning}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <AskDepartment
            session={hodSession}
            departmentName={session.department_name}
            question={question.question}
          />
          {canEdit && notApplicable && (
            <WorkspaceButton onClick={() => void edits.commit(questionId, "")}>
              Undo not applicable
            </WorkspaceButton>
          )}
          {canEdit && !notApplicable && (
            <WorkspaceButton
              onClick={() => void edits.commit(questionId, NA_ANSWER)}
              disabled={!canMarkNotApplicable}
              title={canMarkNotApplicable ? undefined : "At least half of the questions need a real answer"}
            >
              Not applicable
            </WorkspaceButton>
          )}
        </div>
        <div className="flex gap-2">
          <WorkspaceButton onClick={() => onIndexChange(index - 1)} disabled={index === 0}>
            <ChevronLeft className="h-3.5 w-3.5" /> Previous
          </WorkspaceButton>
          <WorkspaceButton
            tone="primary"
            onClick={() => onIndexChange(index + 1)}
            disabled={index === questions.length - 1}
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </WorkspaceButton>
        </div>
      </div>
    </section>
  )
}

function SaveNote({ isSaving, isDirty, isSaved }: { isSaving: boolean; isDirty: boolean; isSaved: boolean }) {
  let text = ""
  if (isSaving) text = "Saving…"
  else if (isDirty) text = "Not saved yet"
  else if (isSaved) text = "Saved"
  return <span role="status" className="text-xs text-slate-500">{text}</span>
}
