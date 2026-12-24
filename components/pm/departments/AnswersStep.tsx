"use client"

import {
  ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, Info, Wand2,
} from "lucide-react"
import { toast } from "sonner"
import {
  ImproveWithAi, questionLabel, useImproveRequests, type ImproveRequests,
} from "@/components/pm/departments/ImproveWithAi"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { ProsePreview } from "@/components/ui/prose-preview"
import { QuestionBody } from "@/components/ui/question-text"
import { useSessionDocuments, type AnswerEdits } from "@/hooks/useDepartmentWorkspace"
import { useDeptClientShare } from "@/hooks/useHod"
import { copyTextToClipboard } from "@/lib/copyText"
import { NA_ANSWER, isNotApplicable, isNotFoundAnswer } from "@/lib/departmentWorkspace"
import { dirOf, languageMismatchWarning } from "@/lib/lang"
import { splitQuestion } from "@/lib/questionText"
import { canEditSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import type { Question, Session } from "@/types"

interface AnswersStepProps {
  session: Session
  questions: Question[]
  edits: AnswerEdits
  index: number
  onIndexChange: (index: number) => void
}

/** Step 2. The question list on the left, one answer at a time on the right. */
export function AnswersStep({ session, questions, edits, index, onIndexChange }: AnswersStepProps) {
  const canEdit = canEditSession(session.status)
  const current = questions[index]
  // Kept here, above the answer cards, so an AI reply outlives its card.
  const improveRequests = useImproveRequests(session.session_id)

  if (!current) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        There are no questions to answer yet.
      </p>
    )
  }

  return (
    <>

      <div className="grid items-start gap-4 lg:grid-cols-[320px_1fr]">
          <QuestionList questions={questions} edits={edits} index={index} onSelect={onIndexChange} />
          <div className="min-w-0">
            <AnswerCard
              key={current.question_id}
              session={session}
              questions={questions}
              edits={edits}
              index={index}
              canEdit={canEdit}
              onIndexChange={onIndexChange}
              improveRequests={improveRequests}
            />
          </div>
        </div>
    </>
  )
}

/** The questions on the left. On wide screens it stays beside the answer card
 *  while the page scrolls, and fits between the pinned header (title, steps and
 *  toolbar, about 10.5rem) and the bottom of the window. */
function QuestionList({
  questions, edits, index, onSelect,
}: {
  questions: Question[]
  edits: AnswerEdits
  index: number
  onSelect: (index: number) => void
}) {
  return (
    <nav
      aria-label="Questions"
      className="max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 lg:sticky lg:top-[10.5rem] lg:max-h-[calc(100vh-12rem)]"
    >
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
              "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start text-[13px] leading-snug transition-colors",
              selected ? "bg-[#4040c8]/10 font-semibold text-[#4040c8]" : "text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className="mt-px w-5 shrink-0 text-end text-xs tabular-nums text-slate-400">{position + 1}</span>
            <span className="line-clamp-2 min-w-0 flex-1" dir="auto">{topic ?? text}</span>
            <StatusMark done={done} />
          </button>
        )
      })}
    </nav>
  )
}

/** A small green tick for an answered question, an amber dot for a missing one. */
function StatusMark({ done }: { done: boolean }) {
  if (done) {
    return (
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
        <Check className="h-2.5 w-2.5" strokeWidth={3} aria-label="Done" />
      </span>
    )
  }
  return (
    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center" aria-label="Missing">
      <span className="h-2 w-2 rounded-full bg-amber-400" />
    </span>
  )
}

/** Copy a text and say whether it worked. */
async function copyAnswerText(text: string): Promise<void> {
  const copied = await copyTextToClipboard(text)
  if (copied) toast.success("Copied")
  else toast.error("Couldn't copy. Select the text and copy it by hand.")
}

function AnswerCard({
  session, questions, edits, index, canEdit, onIndexChange, improveRequests,
}: AnswersStepProps & { canEdit: boolean; improveRequests: ImproveRequests }) {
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

  // What reading the documents wrote for this question, before anyone edited it.
  const stored = session.answers.find((a) => a.question_id === questionId)
  const fromDocuments = stored?.extraction_status === "found" && !!stored.answer?.trim() && !isNotFoundAnswer(stored.answer)
  const notFound = isNotFoundAnswer(stored?.answer) && !answer.trim()
  const files = documents?.answer_sources[questionId] ?? []

  // Still word for word what the client typed on their link.
  const clientAnswer = client.data?.share?.response?.answers?.find((a) => a.question_id === questionId)
  const fromClient = !!answer.trim() && clientAnswer?.answer.trim() === answer.trim()

  // At least half the questions need a real answer, as on the department's page.
  const markedCount = questions.filter((q) => isNotApplicable(edits.answerOf(q.question_id))).length
  const canMarkNotApplicable = markedCount < Math.floor(questions.length / 2)

  /** Put a text in the answer box and save it. */
  const applyAsAnswer = async (value: string) => {
    if (!value.trim()) return
    const saved = await edits.commit(questionId, value)
    if (saved) toast.success("Applied to your answer below")
  }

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
      <SourceCard
        documentAnswer={fromDocuments && !fromClient ? stored?.answer ?? "" : null}
        files={files}
        notFound={notFound}
        canEdit={canEdit}
        onUse={(value) => void applyAsAnswer(value)}
      />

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
          {canEdit && (
            <ImproveWithAi
              questionId={questionId}
              requests={improveRequests}
              questionLabel={questionLabel(question, index)}
              currentAnswer={answer}
              onUse={(value) => edits.commit(questionId, value)}
            />
          )}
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

/**
 * The card above the answer box, as on the department's page: the answer read
 * from the documents, else "Information not found". Nothing when neither applies.
 * The AI's "improve" reply shows in the floating Improve with AI panel instead.
 */
function SourceCard({
  documentAnswer, files, notFound, canEdit, onUse,
}: {
  documentAnswer: string | null
  files: string[]
  notFound: boolean
  canEdit: boolean
  onUse: (value: string) => void
}) {
  if (documentAnswer) {
    const where = files.length > 0 ? files.join(", ") : "your documents"
    return (
      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Wand2 className="h-3.5 w-3.5 text-[#4040c8]" /> Answer from your documents
          <span className="truncate font-normal normal-case tracking-normal">· {where}</span>
        </p>
        <ProsePreview content={documentAnswer} className="text-sm leading-relaxed text-slate-700" />
        {canEdit && (
          <div className="mt-2.5 flex items-center gap-4 border-t border-slate-200 pt-2">
            <CardLink tone="primary" onClick={() => onUse(documentAnswer)}>
              <ArrowUpRight className="h-3.5 w-3.5" /> Use as answer
            </CardLink>
            <CardLink onClick={() => void copyAnswerText(documentAnswer)}>
              <Copy className="h-3 w-3" /> Copy
            </CardLink>
          </div>
        )}
      </div>
    )
  }
  if (notFound) {
    return (
      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="text-sm font-semibold text-amber-900">Information not found in this document</p>
          <p className="mt-0.5 text-xs leading-relaxed text-amber-700">
            The AI couldn&apos;t find an answer to this question in the uploaded documents. Please answer it manually below.
          </p>
        </div>
      </div>
    )
  }
  return null
}

/** A small text button inside a source card. */
function CardLink({
  tone = "plain", className, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "plain" }) {
  return (
    <button
      type="button"
      className={cn(
        "flex items-center gap-1.5 text-xs",
        tone === "primary" ? "font-semibold text-[#4040c8] hover:underline" : "text-slate-500 hover:text-slate-700",
        className,
      )}
      {...props}
    />
  )
}

function SaveNote({ isSaving, isDirty, isSaved }: { isSaving: boolean; isDirty: boolean; isSaved: boolean }) {
  let text = ""
  if (isSaving) text = "Saving…"
  else if (isDirty) text = "Not saved yet"
  else if (isSaved) text = "Saved"
  return <span role="status" className="text-xs text-slate-500">{text}</span>
}
