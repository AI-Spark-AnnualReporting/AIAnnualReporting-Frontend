"use client"

import { useRef } from "react"
import { FileUp, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { ClientDocumentsList } from "@/components/share/ClientDocumentsList"
import { DocFileRow } from "@/components/ui/doc-file-row"
import { LanguageInfoNote } from "@/components/ui/language-info-note"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { useDocLanguageCheck } from "@/hooks/useDocLanguageCheck"
import type { ClientSupportingDocument } from "@/lib/api/share"
import { fileTooBigMessage } from "@/lib/clientUpload"

type DocCheck = ReturnType<typeof useDocLanguageCheck>

interface UploadDocumentsDialogProps {
  open: boolean
  onClose: () => void
  /** The picked files and their language check. Held by the caller, so a failed
   *  upload can put the files back. */
  docCheck: DocCheck
  clientDocuments: ClientSupportingDocument[]
  /** The server's per-file limit in MB, or undefined until it is loaded. */
  maxFileMb: number | undefined
  /** Why the AI can't run now (not enough credits), or null. */
  extractBlocked: string | null
  onExtract: () => void
}

/** "Upload Supporting Documents": the same pop-up as on the department's own
 *  answer page. Extract Answers uploads the files, then reads them. */
export function UploadDocumentsDialog({
  open, onClose, docCheck, clientDocuments, maxFileMb, extractBlocked, onExtract,
}: UploadDocumentsDialogProps) {
  const fileInput = useRef<HTMLInputElement>(null)

  /** Keep the PDF, Word and text files that are small enough, and check their language. */
  const pickFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ""
    const valid: File[] = []
    const wrongType: string[] = []
    for (const file of picked) {
      if (!/\.(pdf|docx?|txt)$/i.test(file.name)) {
        wrongType.push(file.name)
        continue
      }
      const tooBig = fileTooBigMessage(file, maxFileMb)
      if (tooBig) {
        toast.error(tooBig)
        continue
      }
      valid.push(file)
    }
    if (wrongType.length > 0) {
      toast.error(`Only PDF, Word, and TXT files are supported: ${wrongType.join(", ")}`)
    }
    docCheck.addFiles(valid)
  }

  const sizeHint = maxFileMb === undefined ? "" : ` — up to ${maxFileMb} MB each`

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <DialogContent className="flex max-h-[85vh] max-w-lg flex-col rounded-2xl border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-slate-900">Upload Supporting Documents</DialogTitle>
          <DialogDescription className="text-slate-500">
            Upload supporting documents for this report (financial reports, project
            summaries, etc.). Our AI will read them and draft an answer for every question —
            you can review and refine each one here.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col space-y-3">
          {clientDocuments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                From the client ({clientDocuments.length})
              </p>
              <div className="max-h-48 overflow-y-auto">
                <ClientDocumentsList documents={clientDocuments} />
              </div>
              <p className="text-xs text-slate-500">
                Already read when you opened these questions. Add new files below: only the new files are read.
              </p>
            </div>
          )}
          <LanguageInfoNote message={docCheck.note} />
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.docx,.doc,.txt"
            multiple
            className="hidden"
            onChange={pickFiles}
          />

          {docCheck.docs.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="w-full rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-8 text-center transition-colors hover:border-[#4040c8]/40 hover:bg-[#4040c8]/5"
            >
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-slate-100">
                <FileUp className="h-5 w-5 text-slate-400" />
              </div>
              <p className="text-sm font-semibold text-slate-900">Click to attach documents</p>
              <p className="mt-1 text-xs text-slate-500">PDF, DOCX, DOC, TXT{sizeHint}</p>
            </button>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="-mr-2 min-h-0 flex-1 space-y-2 overflow-y-auto pr-2">
                {docCheck.docs.map((doc, index) => (
                  <DocFileRow
                    key={`${doc.file.name}-${index}`}
                    name={doc.file.name}
                    sizeKB={doc.file.size / 1024}
                    lang={doc.lang}
                    languageText={doc.languageText}
                    onRemove={() => docCheck.removeAt(index)}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <WorkspaceButton onClick={() => fileInput.current?.click()}>
                  <FileUp className="h-3.5 w-3.5" /> Add more
                </WorkspaceButton>
                <span className="text-xs text-slate-400">
                  {docCheck.docs.length} file{docCheck.docs.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <WorkspaceButton onClick={onClose}>Cancel</WorkspaceButton>
          <WorkspaceButton
            tone="primary"
            onClick={onExtract}
            disabled={docCheck.docs.length === 0 || docCheck.blocked || !!extractBlocked}
          >
            Extract Answers <Sparkles className="h-3.5 w-3.5" />
          </WorkspaceButton>
        </DialogFooter>
        {extractBlocked && <p role="status" className="text-right text-xs text-amber-700">{extractBlocked}</p>}
      </DialogContent>
    </Dialog>
  )
}
