"use client"

import type { HODQuestion, UploadedQuestion } from "@/lib/api/hod"
import { QuestionText } from "@/components/ui/question-text"
import { dirOf } from "@/lib/lang"
import { cn } from "@/lib/utils"

/* The HOD question upload's review step: the department's questions on the
   left, the file's on the right. Click a file question to add it at the
   end. Or click a question on the left first, then the one from the file
   that replaces it. Click an added or swapped question again to undo.
   Only shows state: UploadQuestions owns it. Plan: hod-question-upload.md. */
export function QuestionUploadReview({
  current,
  uploaded,
  picks,
  adds,
  selectedId,
  answeredIds,
  onClickCurrent,
  onClickUploaded,
}: {
  current: HODQuestion[]
  uploaded: UploadedQuestion[]
  /** Current question id -> index of the uploaded question replacing it. */
  picks: Record<string, number>
  /** Indexes of the uploaded questions added at the end. */
  adds: number[]
  /** The current question waiting for its replacement. */
  selectedId: string | null
  /** Current questions with a written answer (deleted if swapped). */
  answeredIds: Set<string>
  onClickCurrent: (questionId: string) => void
  onClickUploaded: (index: number) => void
}) {
  const selectedNumber = current.findIndex((q) => q.question_id === selectedId) + 1
  const usedBy = usedByIndex(picks)
  const numberById = new Map<string, number>()
  current.forEach((q, i) => numberById.set(q.question_id, i + 1))

  return (
    <div className="space-y-3">
      <p
        className={cn(
          "rounded-lg px-3 py-2 text-xs",
          selectedNumber > 0 ? "bg-[#4040c8]/10 font-bold text-[#3535b5]" : "bg-slate-50 text-slate-600",
        )}
      >
        {selectedNumber > 0
          ? `Now click the question from your file that replaces Q${selectedNumber}.`
          : "Click a question from your file to add it. To swap instead, click one of yours first, then the file's question."}
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            Your questions
          </p>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {current.map((q, i) => {
              const pick = picks[q.question_id]
              const paired = pick !== undefined
              const selected = q.question_id === selectedId
              const answered = answeredIds.has(q.question_id)
              return (
                <button
                  key={q.question_id}
                  type="button"
                  onClick={() => onClickCurrent(q.question_id)}
                  aria-pressed={selected}
                  className={cn(
                    "flex w-full items-start gap-2.5 border-t border-slate-100 px-3 py-2.5 text-left first:border-t-0",
                    selected && "bg-[#4040c8]/10 shadow-[inset_3px_0_0_#4040c8]",
                    paired && "bg-slate-50",
                    !selected && !paired && "bg-white hover:bg-slate-50",
                  )}
                >
                  <span className="w-6 shrink-0 pt-0.5 text-xs font-extrabold text-slate-500">Q{i + 1}</span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className={cn("block", paired && "text-xs text-slate-400 line-through")}>
                      <QuestionText text={q.question} />
                    </span>
                    {paired && (
                      <span dir={dirOf(uploaded[pick].text)} className="mt-1 block font-semibold text-[#3535b5]">
                        → {uploaded[pick].text}
                      </span>
                    )}
                    {paired && answered && (
                      <span className="mt-1 block text-[11px] font-bold text-red-700">Its answer will be deleted</span>
                    )}
                  </span>
                  {answered && !paired && (
                    <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      Answered
                    </span>
                  )}
                  {paired && <span className="shrink-0 text-[11px] font-bold text-slate-500">Undo</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div className="min-w-0">
          <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            From your file
          </p>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {uploaded.map((u, i) => {
              const user = usedBy.get(i)
              const added = adds.includes(i)
              const baseTag = uploadTag(u, user ? numberById.get(user) : undefined, numberById)
              // An added repeat keeps its "Same as" warning next to "Add".
              let tag = baseTag
              if (added) tag = baseTag ? `Add · ${baseTag}` : "Add · Undo"
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onClickUploaded(i)}
                  aria-pressed={added}
                  className={cn(
                    "flex w-full items-start gap-2.5 border-t border-slate-100 px-3 py-2.5 text-left first:border-t-0",
                    user && "bg-slate-50 text-slate-400",
                    added && "bg-[#4040c8]/[0.06] shadow-[inset_3px_0_0_#4040c8]",
                    !user && !added && "bg-white hover:bg-slate-50",
                  )}
                >
                  <span className="w-5 shrink-0 pt-0.5 text-xs font-extrabold text-[#3535b5]">{i + 1}</span>
                  <span dir={dirOf(u.text)} className="min-w-0 flex-1 text-sm">{u.text}</span>
                  {tag && (
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                        user || added ? "bg-[#4040c8]/10 text-[#3535b5]" : "bg-amber-50 text-amber-800",
                      )}
                    >
                      {tag}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Uploaded question index -> the current question id that uses it. */
function usedByIndex(picks: Record<string, number>): Map<number, string> {
  const usedBy = new Map<number, string>()
  for (const [questionId, index] of Object.entries(picks)) {
    usedBy.set(index, questionId)
  }
  return usedBy
}

/** The small tag on an uploaded question: what it's used for, or what it repeats. */
function uploadTag(
  question: UploadedQuestion,
  usedForNumber: number | undefined,
  numberById: Map<string, number>,
): string | null {
  if (usedForNumber) return `Used for Q${usedForNumber}`
  if (question.duplicate_of) return `Same as ${question.duplicate_of}`
  const match = question.matches_question_id ? numberById.get(question.matches_question_id) : undefined
  if (match) return `Same as Q${match}`
  return null
}
