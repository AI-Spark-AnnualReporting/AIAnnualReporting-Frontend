"use client"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { ChevronDown, Download, FileQuestion, FileText, Loader2 } from "lucide-react"

/**
 * The "Download" button on the answering screen, with its two choices:
 * the questions alone, or the questions with the answers saved so far.
 *
 * One component for both places the button appears (overview header and the
 * toolbar), so the two can't drift apart.
 */
export function DownloadQuestionsMenu({
  downloading,
  onDownload,
  className,
}: {
  /** A download is running: the button shows a spinner and can't be opened. */
  downloading: boolean
  /** Called with true for "questions and saved answers", false for questions only. */
  onDownload: (withAnswers: boolean) => void
  className?: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn("shrink-0 border-slate-200 bg-white text-slate-700 hover:bg-slate-50", className)}
          disabled={downloading}
          title="Download the questions as a PDF, with or without your saved answers"
        >
          {downloading
            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            : <Download className="mr-2 h-4 w-4" />}
          Download
          <ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={() => onDownload(false)} className="cursor-pointer gap-2">
          <FileQuestion className="h-4 w-4 text-slate-500" />
          Questions only
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onDownload(true)} className="cursor-pointer items-start gap-2">
          <FileText className="mt-0.5 h-4 w-4 text-slate-500" />
          <span>
            Questions and saved answers
            <span className="block text-xs text-slate-500">
              Answers you haven&apos;t saved yet are not included.
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
