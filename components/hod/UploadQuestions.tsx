"use client"

import { useState } from "react"
import { FileUp, Loader2, Upload } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { QuestionUploadReview } from "@/components/hod/QuestionUploadReview"
import { apiErrorMessage, useApplyQuestionUpload, useParseQuestionUpload } from "@/hooks/useHod"
import type {
  HODAnswer,
  HODQuestion,
  QuestionUploadApplyBody,
  QuestionUploadParse,
} from "@/lib/api/hod"
import { splitQuestion } from "@/lib/questionText"
import { dirOf } from "@/lib/lang"

type Step = "pick" | "review" | "confirm"
type Mode = "swap" | "replace_all"

/* "Upload questions" for Spark (plan: hod-question-upload.md). Choose a
   .docx, .pdf or .txt file, review its questions next to the department's,
   add some, swap some or replace all, confirm. Nothing is saved before the confirm.
   The parent decides when it shows (Spark only, not while the client has
   the questions, not once approved). */
export function UploadQuestions({
  sessionId,
  questions,
  answers,
  afterAssign,
  clientReplied = false,
  deptName,
}: {
  sessionId: string
  questions: HODQuestion[]
  /** The answers a change would delete: the team member's, or the client's once they replied. */
  answers: HODAnswer[]
  /** After Assign & send: the draft is cleared and the person answering is told. */
  afterAssign: boolean
  /** The client has replied: the change also updates their link. */
  clientReplied?: boolean
  deptName: string
}) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>("pick")
  const [found, setFound] = useState<QuestionUploadParse | null>(null)
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Indexes of the file's questions to add at the end (kept in file order).
  const [adds, setAdds] = useState<number[]>([])
  const [mode, setMode] = useState<Mode>("swap")
  const parse = useParseQuestionUpload(sessionId)
  const apply = useApplyQuestionUpload(sessionId, afterAssign)

  const current = questions.filter((q) => q.review_status !== "rejected")
  const answeredIds = answeredQuestionIds(answers)
  const replaceAllTexts = (found?.questions ?? []).filter((q) => !q.duplicate_of).map((q) => q.text)

  const reset = () => {
    setStep("pick")
    setFound(null)
    setPicks({})
    setSelectedId(null)
    setAdds([])
    setMode("swap")
    parse.reset()
  }
  const close = () => {
    setOpen(false)
    reset()
  }

  const readFile = (file: File | undefined) => {
    if (!file) return
    parse.mutate(file, {
      onSuccess: (result) => {
        setFound(result)
        setStep("review")
      },
    })
  }

  const clickCurrent = (questionId: string) => {
    if (picks[questionId] !== undefined) {
      const next = { ...picks }
      delete next[questionId]
      setPicks(next)
      setSelectedId(null)
      return
    }
    setSelectedId(selectedId === questionId ? null : questionId)
  }

  const clickUploaded = (index: number) => {
    if (!selectedId) {
      toggleAdd(index)
      return
    }
    // Swapping it: it can't be added as well.
    setAdds(adds.filter((i) => i !== index))
    const next: Record<string, number> = {}
    // An uploaded question replaces one question at a time: take it off any other.
    for (const [questionId, used] of Object.entries(picks)) {
      if (used !== index) next[questionId] = used
    }
    next[selectedId] = index
    setPicks(next)
    setSelectedId(null)
  }

  // No question of yours selected: a click adds the file's question (or takes it back).
  const toggleAdd = (index: number) => {
    if (Object.values(picks).includes(index)) return // already used for a swap
    if (adds.includes(index)) {
      setAdds(adds.filter((i) => i !== index))
      return
    }
    const next = [...adds, index]
    next.sort((a, b) => a - b)
    setAdds(next)
  }

  const goToConfirm = (next: Mode) => {
    setMode(next)
    setStep("confirm")
  }

  const swapCount = Object.keys(picks).length
  const changeCount = swapCount + adds.length
  const lostIds = mode === "replace_all" ? current.map((q) => q.question_id) : Object.keys(picks)
  const lostCount = lostIds.filter((id) => answeredIds.has(id)).length

  const submit = () => {
    let body: QuestionUploadApplyBody
    if (mode === "replace_all") {
      body = { mode: "replace_all", questions: replaceAllTexts }
    } else {
      const swaps = Object.entries(picks).map(([question_id, index]) => ({
        question_id,
        text: found!.questions[index].text,
      }))
      const added = adds.map((index) => found!.questions[index].text)
      body = { mode: "swap", swaps, added }
    }
    apply.mutate(body, { onSuccess: close })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#4040c8] bg-white px-3 py-2 text-xs font-bold text-[#4040c8] hover:bg-[#4040c8]/[0.04]"
      >
        <Upload className="h-3.5 w-3.5" /> Upload questions
      </button>

      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Upload questions · {deptName}</DialogTitle>
            {/* Hidden after the first step, where the screen explains itself; kept for screen readers. */}
            <DialogDescription className={step === "pick" ? undefined : "sr-only"}>
              We pick out the questions and show them next to your current ones. Nothing is saved until you confirm.
            </DialogDescription>
          </DialogHeader>

          {step === "pick" && (
            <PickFile
              reading={parse.isPending}
              error={parse.isError ? apiErrorMessage(parse.error, "Couldn't read this file.") : null}
              onFile={readFile}
            />
          )}

          {step === "review" && found && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                <span className="font-bold text-[#1A1D2E]">{found.filename}</span> · {found.questions.length}{" "}
                {found.questions.length === 1 ? "question" : "questions"} found
              </p>
              {found.note && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                  {found.note}
                </p>
              )}
              <QuestionUploadReview
                current={current}
                uploaded={found.questions}
                picks={picks}
                adds={adds}
                selectedId={selectedId}
                answeredIds={answeredIds}
                onClickCurrent={clickCurrent}
                onClickUploaded={clickUploaded}
              />
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                {mode === "swap" && lostCount > 0 && (
                  <span className="text-xs font-bold text-red-700">
                    {lostCount} {lostCount === 1 ? "answer" : "answers"} will be deleted.
                  </span>
                )}
                <div className="ml-auto flex flex-wrap gap-2">
                  <button type="button" onClick={close} className="rounded-lg px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => goToConfirm("replace_all")}
                    disabled={replaceAllTexts.length === 0}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#1A1D2E] hover:bg-slate-50 disabled:opacity-40"
                  >
                    Replace all instead
                  </button>
                  <button
                    type="button"
                    onClick={() => goToConfirm("swap")}
                    disabled={changeCount === 0}
                    className="rounded-lg bg-[#4040c8] px-4 py-2 text-xs font-bold text-white hover:bg-[#3535b5] disabled:opacity-40"
                  >
                    {changeCount === 0 ? "Apply changes" : `Apply ${changeCount} ${changeCount === 1 ? "change" : "changes"}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === "confirm" && found && (
            <ConfirmChange
              mode={mode}
              current={current}
              picks={picks}
              adds={adds}
              found={found}
              replaceAllCount={replaceAllTexts.length}
              lostCount={lostCount}
              afterAssign={afterAssign}
              clientReplied={clientReplied}
              deptName={deptName}
              saving={apply.isPending}
              onBack={() => setStep("review")}
              onConfirm={submit}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The ids of questions with a written answer. */
function answeredQuestionIds(answers: HODAnswer[]): Set<string> {
  const ids = new Set<string>()
  for (const answer of answers) {
    if ((answer.answer || "").trim()) ids.add(answer.question_id)
  }
  return ids
}

/** Step 1: choose or drop a file. */
function PickFile({
  reading,
  error,
  onFile,
}: {
  reading: boolean
  error: string | null
  onFile: (file: File | undefined) => void
}) {
  if (reading) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-sm font-semibold text-[#1A1D2E]">
        <Loader2 className="h-6 w-6 animate-spin text-[#4040c8]" />
        Reading the file…
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          onFile(e.dataTransfer.files?.[0])
        }}
        className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[#4040c8]/40 bg-[#4040c8]/[0.03] px-4 py-10 text-center"
      >
        <FileUp className="h-8 w-8 text-[#4040c8]" />
        <p className="text-sm font-bold text-[#1A1D2E]">Drop a file here, or</p>
        <label className="cursor-pointer rounded-lg bg-[#4040c8] px-4 py-2 text-xs font-bold text-white hover:bg-[#3535b5]">
          Choose file
          <input
            type="file"
            accept=".docx,.pdf,.txt"
            className="sr-only"
            onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </label>
        <p className="text-xs text-slate-500">Word (.docx), PDF or text (.txt). One file, questions only.</p>
      </div>
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>
      )}
    </div>
  )
}

/** Last step: what changes, the warnings, and the confirm. */
function ConfirmChange({
  mode,
  current,
  picks,
  adds,
  found,
  replaceAllCount,
  lostCount,
  afterAssign,
  clientReplied,
  deptName,
  saving,
  onBack,
  onConfirm,
}: {
  mode: Mode
  current: HODQuestion[]
  picks: Record<string, number>
  /** Indexes of the file's questions added at the end. */
  adds: number[]
  found: QuestionUploadParse
  replaceAllCount: number
  lostCount: number
  afterAssign: boolean
  clientReplied: boolean
  deptName: string
  saving: boolean
  onBack: () => void
  onConfirm: () => void
}) {
  const replaceAll = mode === "replace_all"
  const skipped = found.questions.length - replaceAllCount
  const answerWord = lostCount === 1 ? "answer" : "answers"
  // Whose answers go: the client's (they replied, not approved yet) or the team member's.
  const lostText = clientReplied
    ? `${replaceAll ? "All " : ""}${lostCount} of the client's ${answerWord} will be deleted. If you send it back, they answer the new questions.`
    : replaceAll
      ? `All ${lostCount} ${answerWord} will be deleted. The team member will answer the new questions from the start.`
      : `${lostCount} ${answerWord} will be deleted. The team member will need to answer the new questions.`
  return (
    <div className="space-y-3">
      <p className="text-base font-extrabold text-[#1A1D2E]">
        {replaceAll ? "Replace all questions?" : "Apply these changes?"}
      </p>

      {replaceAll ? (
        <ChangeRow
          from={`All ${current.length} of your questions`}
          to={`${replaceAllCount} questions from your file${skipped > 0 ? ` (${skipped} repeated skipped)` : ""}`}
        />
      ) : (
        current.map((q, i) =>
          picks[q.question_id] === undefined ? null : (
            <ChangeRow
              key={q.question_id}
              from={`Q${i + 1}  ${splitQuestion(q.question).question}`}
              to={found.questions[picks[q.question_id]].text}
            />
          ),
        )
      )}

      {!replaceAll &&
        adds.map((index) => <AddRow key={`add-${index}`} text={found.questions[index].text} />)}

      {lostCount > 0 && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-bold text-red-700">
          {lostText}
        </p>
      )}
      {clientReplied && (
        <p className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-xs font-semibold text-indigo-900">
          The client&apos;s link is updated too: new questions are marked New. You can still approve their answers
          or send it back to them.
        </p>
      )}
      {afterAssign && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900">
          This clears {deptName}&apos;s outline and draft, and the team member is told. If they already submitted, it goes
          back to them.
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          Back
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={saving}
          className={
            lostCount > 0
              ? "rounded-lg bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
              : "rounded-lg bg-[#4040c8] px-4 py-2 text-xs font-bold text-white hover:bg-[#3535b5] disabled:opacity-60"
          }
        >
          {saving ? "Saving…" : lostCount > 0 ? "Yes, delete answers and apply" : "Yes, apply"}
        </button>
      </div>
    </div>
  )
}

/** One "added at the end" line in the confirm step. */
function AddRow({ text }: { text: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <span className="rounded-md bg-[#4040c8]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#3535b5]">Add</span>
      <span dir={dirOf(text)} className="font-semibold text-[#1A1D2E]">{text}</span>
    </div>
  )
}

/** One "old → new" line in the confirm step. */
function ChangeRow({ from, to }: { from: string; to: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <span className="text-slate-400 line-through">{from}</span>
      <span aria-hidden="true" className="font-extrabold text-[#4040c8]">→</span>
      <span className="font-semibold text-[#1A1D2E]">{to}</span>
    </div>
  )
}
