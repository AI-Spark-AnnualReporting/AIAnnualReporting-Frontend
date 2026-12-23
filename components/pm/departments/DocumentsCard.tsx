"use client"

import { useEffect, useRef, useState } from "react"
import { Copy, FileText, FileUp, Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { ExtractionLoader, type ExtractionResult } from "@/components/department/extraction-loader"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { useAiStep } from "@/hooks/useAiStep"
import { useRefreshDepartment, useSessionDocuments } from "@/hooks/useDepartmentWorkspace"
import { useClientDocuments, useExtractAnswers, useUploadSessionDocument } from "@/hooks/useSessions"
import { useUploadLimit } from "@/hooks/useUploadLimit"
import { fileTooBigMessage } from "@/lib/clientUpload"
import { copyTextToClipboard } from "@/lib/copyText"
import { EXTRACTION_SYSTEM_ISSUE_MESSAGE, forgetFailedExtraction, isBeforeExtraction } from "@/lib/session"
import type { Question, Session } from "@/types"

// How long the loader keeps showing how many answers were found.
const RESULT_SHOWN_MS = 2200

/** The department's files, and the buttons that work with them. */
export function DocumentsCard({
  session, questions, canEdit, saveAnswers,
}: {
  session: Session
  questions: Question[]
  canEdit: boolean
  /** Saves typed answers first, so filling can't overwrite them. */
  saveAnswers: () => Promise<boolean>
}) {
  const sessionId = session.session_id
  const { data } = useSessionDocuments(sessionId)
  const { data: clientDocuments = [] } = useClientDocuments(sessionId)
  const upload = useUploadSessionDocument()
  const extract = useExtractAnswers()
  const refresh = useRefreshDepartment(sessionId)
  const maxFileMb = useUploadLimit()
  const uploadCredits = useAiStep("annual.documents")
  const extractCredits = useAiStep("annual.extract_answers")
  const fileInput = useRef<HTMLInputElement>(null)
  const [filling, setFilling] = useState(false)
  // True while the loader reads the client's files (its wording changes).
  const [fromClient, setFromClient] = useState(false)
  const autoFillStarted = useRef(false)
  const [result, setResult] = useState<ExtractionResult | null>(null)

  const documents = data?.documents ?? []
  const creditsReason = uploadCredits.reason ?? extractCredits.reason

  const uploadFiles = async (files: File[]) => {
    for (const file of files) {
      if (!/\.(pdf|docx?|txt)$/i.test(file.name)) {
        toast.error(`Only PDF, Word, and TXT files are supported: ${file.name}`)
        continue
      }
      const tooBig = fileTooBigMessage(file, maxFileMb)
      if (tooBig) {
        toast.error(tooBig)
        continue
      }
      try {
        await upload.mutateAsync({ sessionId, file })
        toast.success(`${file.name} uploaded`)
      } catch (err) {
        toast.error((err as { message?: string })?.message || `Couldn't upload ${file.name}.`)
      }
    }
  }

  /** Write the missing answers from these documents, or from all of them. */
  const fillAnswers = async (documentIds?: string[]) => {
    const saved = await saveAnswers()
    if (!saved) return
    setResult(null)
    setFilling(true)
    try {
      const found = await extract.mutateAsync({ sessionId, documentIds })
      const kept = found.extracted_answers.filter((a) => a.status === "already_answered").length
      forgetFailedExtraction(sessionId)
      setResult({
        total_questions: found.total_questions,
        found_count: found.found_count,
        not_found_count: found.not_found_count,
        already_answered_count: kept,
      })
      await Promise.all([refresh(), new Promise((done) => setTimeout(done, RESULT_SHOWN_MS))])
    } catch {
      toast.error(EXTRACTION_SYSTEM_ISSUE_MESSAGE)
      await refresh()
    } finally {
      setFilling(false)
    }
  }

  // The first time this opens after the client sent files, read them without a
  // click: the same rule as the department's own answer page. A failed run
  // leaves the session's step where it was, so it tries again next time.
  useEffect(() => {
    if (autoFillStarted.current || clientDocuments.length === 0) return
    if (!canEdit || questions.length === 0 || creditsReason || !isBeforeExtraction(session)) return
    autoFillStarted.current = true
    const readClientFiles = async () => {
      setFromClient(true)
      await fillAnswers(clientDocuments.map((document) => document.id))
      setFromClient(false)
    }
    void readClientFiles()
    // fillAnswers is recreated on every render; the inputs that matter are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, clientDocuments.length, questions.length, canEdit, creditsReason])

  const copyQuestions = async () => {
    const lines = questions.map((question, index) => `${index + 1}. ${question.question}`)
    const copied = await copyTextToClipboard(lines.join("\n\n"))
    if (copied) toast.success("Questions copied")
    else toast.error("Couldn't copy the questions.")
  }

  if (filling) return <ExtractionLoader result={result} hasNewFiles={false} fromClient={fromClient} />

  return (
    <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-sm font-bold text-[#1A1D2E]">Documents</h2>
        {documents.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">No documents yet.</p>
        ) : (
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {documents.map((document) => (
              <li key={document.id} className="inline-flex max-w-xs items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{document.filename}</span>
              </li>
            ))}
          </ul>
        )}
        {canEdit && creditsReason && <p className="mt-1.5 text-xs text-amber-700">{creditsReason}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".pdf,.docx,.doc,.txt"
              className="hidden"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ""
                void uploadFiles(files)
              }}
            />
            <WorkspaceButton
              onClick={() => fileInput.current?.click()}
              disabled={upload.isPending || uploadCredits.blocked}
            >
              {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
              Upload
            </WorkspaceButton>
            <WorkspaceButton
              onClick={() => void fillAnswers()}
              disabled={documents.length === 0 || upload.isPending || !!creditsReason}
              title="Writes an answer for every question that has none"
            >
              <Sparkles className="h-3.5 w-3.5" /> Fill from documents
            </WorkspaceButton>
          </>
        )}
        <WorkspaceButton onClick={copyQuestions}>
          <Copy className="h-3.5 w-3.5" /> Copy questions
        </WorkspaceButton>
      </div>
    </section>
  )
}
