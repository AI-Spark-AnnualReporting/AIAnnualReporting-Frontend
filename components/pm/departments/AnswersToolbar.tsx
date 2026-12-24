"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Download, Eye, FileUp, Loader2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { ExtractionLoader, type ExtractionResult } from "@/components/department/extraction-loader"
import { InsightsButton } from "@/components/pm/departments/InsightsButton"
import { UploadDocumentsDialog } from "@/components/pm/departments/UploadDocumentsDialog"
import { ViewDocumentsDialog } from "@/components/pm/departments/ViewDocumentsDialog"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { useAiStep } from "@/hooks/useAiStep"
import { useRefreshDepartment, useSessionDocuments } from "@/hooks/useDepartmentWorkspace"
import { useDocLanguageCheck } from "@/hooks/useDocLanguageCheck"
import { useClientDocuments, useExtractAnswers, useUploadSessionDocument } from "@/hooks/useSessions"
import { useUploadLimit } from "@/hooks/useUploadLimit"
import { departmentApi } from "@/lib/api/department"
import {
  EXTRACTION_SYSTEM_ISSUE_MESSAGE,
  forgetFailedExtraction,
  isBeforeExtraction,
  readFailedExtraction,
  rememberFailedExtraction,
  type ExtractionTarget,
} from "@/lib/session"
import type { Question, Session } from "@/types"

// How long the loader keeps showing how many answers were found.
const RESULT_SHOWN_MS = 2200
// How long the loader stays after a failed run, before the banner shows.
const FAILURE_SHOWN_MS = 1400

function wait(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms))
}

/**
 * The pinned buttons of the Answers step: Upload Documents, View Uploaded
 * Documents, Download Questions, Additional Insights and Write draft. Upload works as on the department's own
 * answer page: Extract Answers uploads the files and reads them, a failed read
 * shows Try again, and the client's files are read by themselves the first time.
 */
export function AnswersToolbar({
  session, questions, canEdit, saveAnswers, draftButtons,
}: {
  session: Session
  questions: Question[]
  canEdit: boolean
  /** Saves typed answers first, so reading the files can't overwrite them. */
  saveAnswers: () => Promise<boolean>
  /** Buttons shown last in the row: Write draft and "Go to next missing". */
  draftButtons?: React.ReactNode
}) {
  const sessionId = session.session_id
  const { data } = useSessionDocuments(sessionId)
  const { data: clientDocuments = [] } = useClientDocuments(sessionId)
  const upload = useUploadSessionDocument()
  const extract = useExtractAnswers()
  const refresh = useRefreshDepartment(sessionId)
  const maxFileMb = useUploadLimit()
  const docCheck = useDocLanguageCheck(session.content_language ?? "english")
  const readCredits = useAiStep("annual.documents")
  const extractCredits = useAiStep("annual.extract_answers")
  const extractBlocked = readCredits.reason ?? extractCredits.reason

  const [uploadOpen, setUploadOpen] = useState(false)
  const [viewOpen, setViewOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [result, setResult] = useState<ExtractionResult | null>(null)
  // False when only the client's files are read (the loader's wording changes).
  const [hasNewFiles, setHasNewFiles] = useState(true)
  const [fromClient, setFromClient] = useState(false)
  // The last read that failed. Kept for this tab, so it survives a reload.
  const [failed, setFailed] = useState<ExtractionTarget | null>(() =>
    typeof window === "undefined" ? null : readFailedExtraction(sessionId),
  )
  const autoReadStarted = useRef(false)

  const documents = data?.documents ?? []

  /** Read these files and fill the empty answers, behind the loader. */
  const runExtraction = async (target: ExtractionTarget) => {
    const saved = await saveAnswers()
    if (!saved) return
    setResult(null)
    setFromClient(target.fromClient)
    setReading(true)
    try {
      const found = await extract.mutateAsync({ sessionId, documentIds: target.documentIds })
      setFailed(null)
      forgetFailedExtraction(sessionId)
      setResult({
        total_questions: found.total_questions,
        found_count: found.found_count,
        not_found_count: found.not_found_count,
        already_answered_count: found.extracted_answers.filter((a) => a.status === "already_answered").length,
      })
      await Promise.all([refresh(), wait(RESULT_SHOWN_MS)])
    } catch {
      toast.error(EXTRACTION_SYSTEM_ISSUE_MESSAGE)
      setFailed(target)
      rememberFailedExtraction(sessionId, target)
      await Promise.all([refresh(), wait(FAILURE_SHOWN_MS)])
    } finally {
      setReading(false)
    }
  }

  /** Extract Answers: upload every picked file, then read only those files. */
  const uploadAndExtract = async () => {
    const files = [...docCheck.files]
    if (files.length === 0) return
    setUploadOpen(false)
    setHasNewFiles(true)
    setResult(null)
    setReading(true)

    // The ids are what gets read; their count means a retry only re-sends
    // the files that did not upload.
    const uploadedIds: string[] = []
    try {
      for (const file of files) {
        const uploaded = await upload.mutateAsync({ sessionId, file })
        uploadedIds.push(uploaded.document_id)
      }
    } catch (err) {
      // Nothing was read: put the files not yet uploaded back in the pop-up.
      setReading(false)
      docCheck.setAll(files.slice(uploadedIds.length))
      setUploadOpen(true)
      toast.error((err as { message?: string })?.message || "Document upload failed — please check your files and try again.")
      return
    }

    try {
      await runExtraction({
        documentIds: uploadedIds,
        fromClient: false,
        fileNames: files.map((file) => file.name),
      })
    } finally {
      docCheck.reset()
    }
  }

  /** The banner's Try again: the same files as the failed run. */
  const retryFailed = async () => {
    if (!failed) return
    setHasNewFiles(false)
    await runExtraction(failed)
  }

  const openUpload = () => {
    docCheck.reset()
    setUploadOpen(true)
  }

  // The first time this opens after the client sent files, read them without a
  // click. A failed run leaves the session's step where it was, so it tries
  // again next time.
  useEffect(() => {
    if (autoReadStarted.current || clientDocuments.length === 0) return
    if (!canEdit || questions.length === 0 || !isBeforeExtraction(session)) return
    autoReadStarted.current = true
    const readClientFiles = async () => {
      setHasNewFiles(false)
      await runExtraction({
        documentIds: clientDocuments.map((document) => document.id),
        fromClient: true,
        fileNames: clientDocuments.map((document) => document.filename),
      })
    }
    void readClientFiles()
    // runExtraction is recreated on every render; the inputs that matter are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, clientDocuments.length, questions.length, canEdit])

  if (reading) return <ExtractionLoader result={result} hasNewFiles={hasNewFiles} fromClient={fromClient} />

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap justify-end gap-2">
        {canEdit && (
          <WorkspaceButton onClick={openUpload} title="Upload supporting documents and let AI draft answers">
            <FileUp className="h-3.5 w-3.5" /> Upload Documents
          </WorkspaceButton>
        )}
        <WorkspaceButton onClick={() => setViewOpen(true)}>
          <Eye className="h-3.5 w-3.5" /> View Uploaded Documents ({documents.length})
        </WorkspaceButton>
        <DownloadQuestionsButton sessionId={sessionId} />
        <InsightsButton session={session} canEdit={canEdit} />
        {draftButtons}
      </div>

      {failed && <FailedBanner target={failed} onRetry={() => void retryFailed()} />}

      <ViewDocumentsDialog
        // Remounted on each open, so it starts on the right tab.
        key={viewOpen ? "open" : "closed"}
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        departmentName={session.department_name}
        clientDocuments={clientDocuments}
        allDocuments={documents}
      />
      <UploadDocumentsDialog
        open={uploadOpen}
        onClose={() => { setUploadOpen(false); docCheck.reset() }}
        docCheck={docCheck}
        clientDocuments={clientDocuments}
        maxFileMb={maxFileMb}
        extractBlocked={extractBlocked}
        onExtract={() => void uploadAndExtract()}
      />
    </div>
  )
}

/** Downloads the question list as a PDF. The server makes it fresh each time. */
function DownloadQuestionsButton({ sessionId }: { sessionId: string }) {
  const [downloading, setDownloading] = useState(false)

  const download = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      const { blob, filename } = await departmentApi.downloadQuestions(sessionId)
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error("Couldn't download questions — please try again.")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <WorkspaceButton onClick={() => void download()} disabled={downloading} title="Download the question list as a PDF">
      {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
      Download Questions
    </WorkspaceButton>
  )
}

/** A read that failed because of a system issue. Stays until Try again works. */
function FailedBanner({ target, onRetry }: { target: ExtractionTarget; onRetry: () => void }) {
  const what = target.fromClient
    ? "Answers were not extracted from the client's supporting documents"
    : `Answers were not extracted from your uploaded documents (${target.fileNames.join(", ")})`
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5">
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-amber-900">{what}</p>
        <p className="text-xs text-amber-800">
          This happened because of a system issue. Your documents are safe. Try again, or answer the questions yourself.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-800"
      >
        <RotateCcw className="h-3.5 w-3.5" /> Try again
      </button>
    </div>
  )
}
