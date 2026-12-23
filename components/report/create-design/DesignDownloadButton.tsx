"use client"

/**
 * Create Design's "Download" button: the designed report as a draft PDF (to share
 * and discuss) or an InDesign file (for a designer), while the PM keeps editing.
 *
 * Greyed until every part of the report has a design, because anything left
 * prints as a plain page and the draft would not show what was designed. Not a
 * dead button though: clicking it lists EVERYTHING still missing in one place,
 * each row a link to that item, instead of a toast that names one thing and
 * disappears.
 */

import { useMutation } from "@tanstack/react-query"
import { ChevronDown, CircleAlert, FileDown, FileText, Loader2, PenTool } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { saveDownloadedFile } from "@/hooks/useReportBuilder"
import { downloadAnnualReport } from "@/lib/api/annual-design"
import {
  GAP_REASON_TEXT, draftFilename, gapCountText, type DesignGap,
} from "@/lib/designDownload"
import { cn } from "@/lib/utils"

type DownloadFormat = "pdf" | "idml"

const PREPARING_TEXT: Record<DownloadFormat, string> = {
  pdf: "Preparing PDF…",
  idml: "Preparing InDesign file…",
}

export function DesignDownloadButton({
  cycleId,
  gaps,
  saving,
  approved,
  onGoTo,
}: {
  cycleId: string
  /** Everything still missing a design; empty when the draft can be downloaded. */
  gaps: DesignGap[]
  /** A pick is still being saved; the file would not include it yet. */
  saving: boolean
  /** The report is signed off: the file is the final one, not a draft. */
  approved: boolean
  /** Open one missing item on screen. */
  onGoTo: (gap: DesignGap) => void
}) {
  const download = useMutation({
    mutationFn: (format: DownloadFormat) => downloadAnnualReport(cycleId, format),
    onSuccess: ({ blob, filename }, format) => {
      saveDownloadedFile(blob, draftFilename(filename, approved))
      if (approved) {
        toast.success(format === "pdf" ? "PDF downloaded" : "InDesign file downloaded")
      } else {
        toast.success(
          format === "pdf" ? "Draft PDF downloaded" : "Draft InDesign file downloaded",
          { description: "Share it for feedback. You can keep changing the design here." },
        )
      }
    },
    onError: (err: Error) =>
      toast.error(err?.message || "Couldn't prepare the file. Try again in a minute."),
  })

  const ready = gaps.length === 0
  const busy = download.isPending

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant={ready ? "brand" : "outline"}
          // Not `disabled` when items are missing: a disabled button can't be
          // clicked, and clicking is how the PM sees what is left.
          disabled={busy || saving}
          aria-label={
            ready ? "Download the design" : `Download — ${gapCountText(gaps.length)} still need a design`
          }
          title={
            busy
              ? "This can take a couple of minutes"
              : saving
                ? "Saving your last change…"
                : undefined
          }
          className={cn("h-8", !ready && !busy && "text-slate-500")}
        >
          {busy ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              {PREPARING_TEXT[download.variables ?? "pdf"]}
            </>
          ) : (
            <>
              <FileDown className="mr-1.5 h-3.5 w-3.5" />
              Download
              {!ready && (
                <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold tabular-nums text-amber-800">
                  {gaps.length}
                </span>
              )}
              <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-70" />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-[340px]">
        {ready ? (
          <>
            <DropdownMenuLabel className="pb-1">
              {approved ? "Download the report" : "Download a draft"}
              {!approved && (
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  To share and discuss. You can keep editing the design after.
                </span>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => download.mutate("pdf")} className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              <span className="flex-1">PDF</span>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">To share</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => download.mutate("idml")} className="flex items-center gap-2">
              <PenTool className="h-4 w-4" />
              <span className="flex-1">InDesign (.idml)</span>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">For designers</span>
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="pb-1">
              Finish the design to download
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                {gapCountText(gaps.length)} would print as plain pages. Click one to go to it.
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="max-h-[320px] overflow-y-auto">
              {gaps.map((gap) => (
                <DropdownMenuItem
                  key={gap.target.kind === "section" ? gap.target.code : gap.target.kind}
                  onClick={() => onGoTo(gap)}
                  className="flex items-center gap-2"
                >
                  <CircleAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span className="min-w-0 flex-1 truncate">{gap.label}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {GAP_REASON_TEXT[gap.reason]}
                  </span>
                </DropdownMenuItem>
              ))}
            </div>
            <DropdownMenuSeparator />
            <div className="flex items-center gap-3 px-2 py-1.5 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1 opacity-60"><FileText className="h-3 w-3" /> PDF</span>
              <span className="flex items-center gap-1 opacity-60"><PenTool className="h-3 w-3" /> InDesign</span>
              <span className="ml-auto">Available once everything is designed</span>
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
