"use client"

import { useRef } from "react"
import { FileText, Loader2, Upload } from "lucide-react"
import type { ApiError } from "@/lib/api/client"
import type { BaseTextStatus } from "@/lib/api/pm"
import { cn } from "@/lib/utils"

// Word and plain text only, the same list as the other manual-section uploads
// (the backend's EXTRACT_TEXT_EXTENSIONS). PDF is not read into text there.
const ACCEPTED = ".docx,.doc,.txt"

/**
 * Batch 1, a "Drafted for you" card: where the AI's starting text comes from
 * (user decision 2026-12-14). Found in the previous report, the company
 * description (About the Company only), an uploaded file, or missing — then
 * an upload is required before Batch 1 can go ahead.
 * Shown only when the PM chose "Draft it for me" as the source. No Preview and
 * no "Use a file instead" (user decision 2026-12-20, plan batch-one-source-dropdown.md).
 */
export function BaseTextPanel({
  status,
  busy,
  error,
  onUpload,
  onRemove,
}: {
  status: BaseTextStatus | undefined
  busy: boolean
  error: string | null
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)

  if (!status) {
    return (
      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" />
        Checking for last year&apos;s text…
      </p>
    )
  }

  const pickFile = () => fileInput.current?.click()
  const fileInputEl = (
    <input
      ref={fileInput}
      type="file"
      accept={ACCEPTED}
      className="hidden"
      aria-label={`Upload last year's ${status.title}`}
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (file) onUpload(file)
      }}
    />
  )
  const link = "text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50"

  if (status.state === "missing") {
    return (
      <div className="space-y-2">
        {fileInputEl}
        <p className="text-xs text-amber-800">
          <span className="font-medium">No previous <bdi>{status.title}</bdi> found.</span> Upload last
          year&apos;s text so the AI can update it for this year.
        </p>
        <button
          type="button"
          onClick={pickFile}
          disabled={busy}
          className={cn(
            "flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center transition-colors",
            "hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-60",
          )}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          ) : (
            <Upload className="h-4 w-4 text-indigo-600" />
          )}
          <span className="text-xs font-medium text-slate-900">
            {busy ? "Reading the file…" : <>Upload last year&apos;s <bdi>{status.title}</bdi></>}
          </span>
          <span className="text-[11px] text-slate-500">Word (.docx) or text (.txt) · only this statement</span>
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    )
  }

  if (status.state === "upload") {
    return (
      <div className="space-y-2">
        {fileInputEl}
        <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-2.5">
          <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-xs font-medium text-slate-900">
              {status.file_name ?? "Uploaded file"}
            </p>
            <p className="text-[11px] text-green-700">Text read · {status.word_count} words</p>
          </div>
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
        </div>
        <div className="flex gap-3">
          <button type="button" className={link} onClick={pickFile} disabled={busy}>
            Replace
          </button>
          <button
            type="button"
            className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
            onClick={onRemove}
            disabled={busy}
          >
            Remove
          </button>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    )
  }

  // Found: the uploaded previous report, the previous report in this app, or the company description.
  return <p className="text-xs leading-relaxed text-slate-600">{foundTextSentence(status)}</p>
}

/** The message to show for a failed upload or remove. */
export function baseTextError(err: unknown): string {
  return (err as ApiError)?.message || "That didn't work. Try again."
}

const UPDATED_WITH = "with this year's strategic brief, concept messages and any uploaded meetings."

/** What the AI does with a found starting text, as one sentence. */
export function foundTextSentence(status: BaseTextStatus): string {
  if (status.state === "company_description") {
    return `The AI updates the company description ${UPDATED_WITH}`
  }
  if (status.state === "previous_report") {
    const report = status.fiscal_year
      ? `the uploaded FY${status.fiscal_year} annual report`
      : "the uploaded annual report"
    return `The AI updates last year's text from ${report} ${UPDATED_WITH}`
  }
  const report = status.fiscal_year ? `the FY${status.fiscal_year} report in this app` : "last year's report in this app"
  return `The AI updates last year's text from ${report} ${UPDATED_WITH}`
}
