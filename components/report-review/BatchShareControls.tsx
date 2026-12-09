"use client"

import { useState } from "react"
import { Send, X, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { ReportReviewState, ReportShare } from "@/lib/api/reportReview"
import { ClientReviewCard } from "./ClientReviewCard"
import { ShareWithClientDialog } from "./ShareWithClientDialog"

/**
 * Batch delivery: Batch 1's client review in the Builder header.
 *
 * Before Batch 1 is sent: a "Share Batch 1 with client" button (Spark only).
 * After: a status chip that opens a side panel holding the client review
 * card (link, Copy, Resend, the client's note and comments, Share version 2).
 * The panel is placed against the nearest positioned ancestor: the Builder.
 */

const CHIP: Record<ReportShare["status"], { label: string; dot: string; box: string }> = {
  pending: { label: "With the client", dot: "bg-amber-600", box: "border-amber-300 bg-amber-50 text-amber-900" },
  changes_requested: { label: "Changes requested", dot: "bg-red-600", box: "border-red-300 bg-red-50 text-red-900" },
  approved: { label: "Approved by client", dot: "bg-green-600", box: "border-green-300 bg-green-50 text-green-900" },
  revoked: { label: "Link withdrawn", dot: "bg-slate-400", box: "border-slate-200 bg-white text-slate-700" },
}

export function BatchShareControls({
  cycleId,
  state,
  isSpark,
}: {
  cycleId: string
  state: ReportReviewState
  isSpark: boolean
}) {
  const [panelOpen, setPanelOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const share = state.share
  const latest = state.versions[0]

  if (!share) {
    // Only Spark sends; everyone else sees nothing until it is sent.
    if (!isSpark) return null
    const blocker = state.validation_blocker
    return (
      <>
        <Button
          onClick={() => setShareOpen(true)}
          disabled={!!blocker}
          title={blocker ?? undefined}
          className="shrink-0 bg-indigo-600 text-white hover:bg-indigo-700"
        >
          <Send className="mr-1.5 h-4 w-4" />
          Share Batch 1 with client
        </Button>
        <ShareWithClientDialog
          cycleId={cycleId}
          open={shareOpen}
          onOpenChange={setShareOpen}
          versionLabel="Batch 1 version 1"
          batch
        />
      </>
    )
  }

  const chip = CHIP[share.status]
  return (
    <>
      <button
        type="button"
        onClick={() => setPanelOpen((open) => !open)}
        aria-expanded={panelOpen}
        className={`flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${chip.box}`}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${chip.dot}`} />
        {chip.label}
        {latest ? ` · v${latest.version_no}` : ""}
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {panelOpen && (
        <div className="absolute bottom-0 right-0 top-14 z-30 flex w-[380px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex shrink-0 items-center justify-between px-4 pt-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Batch 1</span>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label="Close the client review"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-1">
            <ClientReviewCard cycleId={cycleId} state={state} isSpark={isSpark} locked={false} batch />
          </div>
        </div>
      )}
    </>
  )
}
