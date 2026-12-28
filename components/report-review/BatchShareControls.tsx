"use client"

import { useState } from "react"
import { X, ChevronDown, MessageSquareText } from "lucide-react"
import { ShareMenu } from "@/components/share/ShareMenu"
import { useReportReview } from "@/hooks/useReportReview"
import type { ReportShare } from "@/lib/api/reportReview"
import { ClientReviewCard } from "./ClientReviewCard"
import { ShareWithClientDialog } from "./ShareWithClientDialog"

/**
 * Batch delivery: each batch's client review in the Builder header, one chip
 * per batch (mockup "Batches" board).
 *
 * A batch not sent yet: the Share menu (Spark only).
 * A sent batch: a status chip that opens a side panel holding its client
 * review card (link, Copy, Resend, the client's note and comments). One panel
 * is open at a time. The panel is placed against the nearest positioned
 * ancestor: the Builder.
 */

const CHIP: Record<ReportShare["status"], { label: string; dot: string; box: string }> = {
  pending: { label: "With the client", dot: "bg-amber-600", box: "border-amber-300 bg-amber-50 text-amber-900" },
  changes_requested: { label: "Changes requested", dot: "bg-red-600", box: "border-red-300 bg-red-50 text-red-900" },
  approved: { label: "Approved", dot: "bg-green-600", box: "border-green-300 bg-green-50 text-green-900" },
  revoked: { label: "Link withdrawn", dot: "bg-slate-400", box: "border-slate-200 bg-white text-slate-700" },
}

export function BatchShareControls({
  cycleId,
  batchNos,
  isSpark,
}: {
  cycleId: string
  /** The batches to show, in order (the Builder passes the open tab's batch only). */
  batchNos: number[]
  isSpark: boolean
}) {
  const [openBatch, setOpenBatch] = useState<number | null>(null)
  return (
    <>
      {batchNos.map((batchNo) => (
        <BatchChip
          key={batchNo}
          cycleId={cycleId}
          batchNo={batchNo}
          isSpark={isSpark}
          panelOpen={openBatch === batchNo}
          onTogglePanel={() => setOpenBatch(openBatch === batchNo ? null : batchNo)}
        />
      ))}
    </>
  )
}

/** One batch: its Share button, or its status chip and side panel. */
function BatchChip({
  cycleId,
  batchNo,
  isSpark,
  panelOpen,
  onTogglePanel,
}: {
  cycleId: string
  batchNo: number
  isSpark: boolean
  panelOpen: boolean
  onTogglePanel: () => void
}) {
  const [shareOpen, setShareOpen] = useState(false)
  const state = useReportReview(cycleId, true, false, batchNo).data
  if (!state) return null
  const share = state.share
  const latest = state.versions[0]

  if (!share) {
    // Only Spark sends; everyone else sees nothing until it is sent.
    if (!isSpark) return null
    const blocker = state.validation_blocker
    return (
      <>
        <ShareMenu
          title={`Batch ${batchNo}`}
          onShareWithClient={() => setShareOpen(true)}
          clientBlockedReason={blocker}
          linkQuery={`?batch=${batchNo}`}
        />
        <ShareWithClientDialog
          cycleId={cycleId}
          open={shareOpen}
          onOpenChange={setShareOpen}
          versionLabel={`Batch ${batchNo} version 1`}
          batch={batchNo}
        />
      </>
    )
  }

  const chip = CHIP[share.status]
  return (
    <>
      <button
        type="button"
        onClick={onTogglePanel}
        aria-expanded={panelOpen}
        className={`flex h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${chip.box}`}
      >
        <span className="rounded-md bg-white/70 px-1.5 text-xs font-bold">B{batchNo}</span>
        <span className={`h-2.5 w-2.5 rounded-full ${chip.dot}`} />
        {chip.label}
        {latest ? ` · v${latest.version_no}` : ""}
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {isSpark && (
        <ShareMenu
          title={`Batch ${batchNo}`}
          onShareWithClient={() => {
            if (!panelOpen) onTogglePanel()
          }}
          alreadyWithClient
          linkQuery={`?batch=${batchNo}`}
        />
      )}
      {panelOpen && <BatchPanel cycleId={cycleId} batchNo={batchNo} isSpark={isSpark} onClose={onTogglePanel} />}
    </>
  )
}

/** A batch's client review in a side panel, placed against the Builder. */
function BatchPanel({
  cycleId,
  batchNo,
  isSpark,
  onClose,
}: {
  cycleId: string
  batchNo: number
  isSpark: boolean
  onClose: () => void
}) {
  const state = useReportReview(cycleId, true, false, batchNo).data
  if (!state) return null
  return (
    <div className="absolute bottom-0 right-0 top-14 z-30 flex w-[380px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div className="flex shrink-0 items-center justify-between px-4 pt-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Batch {batchNo}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the client review"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-1">
        <ClientReviewCard cycleId={cycleId} state={state} isSpark={isSpark} locked={false} batch={batchNo} />
      </div>
    </div>
  )
}

/**
 * Draft 1 (Stage 3): one "Client comments" chip for the batches the client
 * asked to change, instead of a chip per batch (user request 2026-12-10).
 * It opens a list; each batch opens its side panel.
 */
export function BatchCommentsMenu({
  cycleId,
  batchNos,
  isSpark,
}: {
  cycleId: string
  batchNos: number[]
  isSpark: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openBatch, setOpenBatch] = useState<number | null>(null)
  if (batchNos.length === 0) return null
  const label = batchNos.length === 1 ? `Batch ${batchNos[0]}` : `${batchNos.length} batches`
  return (
    <>
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          className="flex h-10 items-center gap-2 rounded-full border border-red-300 bg-red-50 px-3 text-sm font-semibold text-red-900"
        >
          <MessageSquareText className="h-4 w-4" />
          Client comments · {label}
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-full z-40 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
            {batchNos.map((batchNo) => (
              <BatchMenuRow
                key={batchNo}
                cycleId={cycleId}
                batchNo={batchNo}
                onPick={() => {
                  setOpenBatch(batchNo)
                  setMenuOpen(false)
                }}
              />
            ))}
          </div>
        )}
      </div>
      {openBatch !== null && (
        <BatchPanel cycleId={cycleId} batchNo={openBatch} isSpark={isSpark} onClose={() => setOpenBatch(null)} />
      )}
    </>
  )
}

/** One batch in the Client comments list: its status and version. */
function BatchMenuRow({ cycleId, batchNo, onPick }: { cycleId: string; batchNo: number; onPick: () => void }) {
  const state = useReportReview(cycleId, true, false, batchNo).data
  const share = state?.share
  const latest = state?.versions[0]
  const chip = share ? CHIP[share.status] : null
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"
    >
      <span className="font-semibold text-slate-900">Batch {batchNo}</span>
      {chip && <span className={`h-2 w-2 rounded-full ${chip.dot}`} />}
      <span className="text-xs text-slate-500">
        {chip ? chip.label : "Loading…"}
        {latest ? ` · v${latest.version_no}` : ""}
      </span>
    </button>
  )
}
