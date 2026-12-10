"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Layers, MessageSquareText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { pmApi, type BatchSummary, type BatchesOverview } from "@/lib/api/pm"
import { cn } from "@/lib/utils"

/* Batch delivery (Spark only): where each part of the report stands, on the
   cycle page. One row per batch, then the next batch, Draft 1 and Final draft.
   Draft 1 and Final draft only show their wait text until Stage 3.
   Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-2.md */

interface Row {
  key: string
  number: number
  title: string
  status: { label: string; tone: string }
  detail: string
  action?: { label: string; href: string; primary?: boolean }
  active?: boolean
}

const TONES = {
  idle: "bg-slate-100 text-slate-600",
  working: "bg-blue-50 text-blue-700",
  client: "bg-amber-50 text-amber-800",
  changes: "bg-red-50 text-red-700",
  done: "bg-green-50 text-green-700",
}

/** The status pill of one batch: the client's answer first, then how far writing got. */
function batchStatus(batch: BatchSummary): { label: string; tone: string } {
  if (batch.share_status === "approved") return { label: "Approved by client", tone: TONES.done }
  if (batch.share_status === "pending") return { label: "With the client", tone: TONES.client }
  if (batch.share_status === "changes_requested") return { label: "Changes requested", tone: TONES.changes }
  if (batch.written_count === 0) return { label: "Picked", tone: TONES.idle }
  if (batch.written_count < batch.section_count) return { label: "In progress", tone: TONES.working }
  return { label: "Written", tone: TONES.working }
}

/** Where a batch's screen is: Batch 1 has its own. */
function batchScreen(cycleId: string, batchNo: number): string {
  return batchNo === 1 ? `/pm/cycles/${cycleId}/batch-1` : `/pm/cycles/${cycleId}/batches/${batchNo}`
}

/** One row per batch. A batch with nothing written yet goes back to its screen. */
function batchRows(cycleId: string, overview: BatchesOverview): Row[] {
  const latestNo = overview.batches.length
  return overview.batches.map((batch) => {
    const written = batch.written_count > 0
    const version = batch.version_no ? ` · version ${batch.version_no}` : ""
    // An earlier batch that went to the client: what it sent, and its own
    // Builder tab to read it (user decision 2026-12-10).
    if (batch.share_status && batch.batch_no < latestNo) {
      const sent = batch.sent_sections.length
      return {
        key: `batch-${batch.batch_no}`,
        number: batch.batch_no,
        title: `Batch ${batch.batch_no}`,
        status: batchStatus(batch),
        detail: `${sent} ${sent === 1 ? "section" : "sections"} sent${version}`,
        action: { label: "View sections", href: `/pm/cycles/${cycleId}/build?batch=${batch.batch_no}` },
        active: false,
      }
    }
    return {
      key: `batch-${batch.batch_no}`,
      number: batch.batch_no,
      title: `Batch ${batch.batch_no}`,
      status: batchStatus(batch),
      detail: `${batch.written_count} of ${batch.section_count} sections written${version}`,
      action: written
        ? { label: "Open builder", href: `/pm/cycles/${cycleId}/build` }
        : { label: `Continue Batch ${batch.batch_no}`, href: batchScreen(cycleId, batch.batch_no), primary: true },
      active: written && batch.share_status !== "approved",
    }
  })
}

/** The batch after the last one: Make Batch N, or what it waits for. */
function nextRow(cycleId: string, overview: BatchesOverview): Row | null {
  const latest = overview.batches.length
  const nextNo = overview.next_batch_no
  // A picked but unwritten batch already has its own row ("Continue Batch N").
  if (nextNo <= latest) return null
  // Every department approved and used: no next batch, Draft 1 is next.
  if (nextNo > 1 && batchesFinished(overview)) return null
  if (nextNo === 1) {
    return {
      key: "next",
      number: 1,
      title: "Batch 1",
      status: { label: "Not started", tone: TONES.idle },
      detail: "Written from the brief and concept messages; no department needed",
      action: { label: "Choose Batch 1 sections", href: batchScreen(cycleId, 1), primary: true },
    }
  }
  if (overview.can_make_next) {
    const names = overview.departments.filter((d) => d.is_new).map((d) => d.name)
    return {
      key: "next",
      number: nextNo,
      title: `Batch ${nextNo}`,
      status: { label: "Ready", tone: TONES.working },
      detail: `New department data: ${names.join(", ")}`,
      action: { label: `Make Batch ${nextNo}`, href: batchScreen(cycleId, nextNo), primary: true },
    }
  }
  return {
    key: "next",
    number: nextNo,
    title: `Batch ${nextNo}`,
    status: { label: "Not started", tone: TONES.idle },
    detail:
      overview.departments.length === 0
        ? "Waits for the first department to be approved"
        : "Waits for another department to be approved",
  }
}

/**
 * True when every department is approved and none of their data is still
 * unused: no later batch can happen, Draft 1 comes next and takes the
 * client's last comments (user decision 2026-12-10).
 */
function batchesFinished(overview: BatchesOverview): boolean {
  const total = overview.departments_total
  const allApproved = total > 0 && overview.departments.length === total
  return allApproved && !overview.can_make_next
}

/** Draft 1 and Final draft: wait text only until Stage 3. */
function finalRows(overview: BatchesOverview, start: number): Row[] {
  const approved = overview.departments.length
  const total = overview.departments_total
  const draftOne: Row = batchesFinished(overview)
    ? {
        key: "draft-1",
        number: start,
        title: "Draft 1",
        status: { label: "Next", tone: TONES.working },
        detail: `Every department is approved (${approved} of ${total}). Draft 1 comes next, with the client's last comments.`,
      }
    : {
        key: "draft-1",
        number: start,
        title: "Draft 1",
        status: { label: "Not started", tone: TONES.idle },
        detail: `Opens when every department is approved (${approved} of ${total} approved)`,
      }
  return [
    draftOne,
    {
      key: "final",
      number: start + 1,
      title: "Final draft",
      status: { label: "Not started", tone: TONES.idle },
      detail: "After client comments on Draft 1",
    },
  ]
}

/**
 * The client sent their concept message choices and Spark hasn't approved
 * them: a way back to the kickoff screen to approve (user decision 2026-12-10).
 */
function ReviewMessagesStrip({ cycleId }: { cycleId: string }) {
  return (
    <div className="mx-5 mb-1 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white">
        <MessageSquareText className="h-4 w-4 text-indigo-700" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-indigo-950">The client sent their concept message choices</p>
        <p className="mt-0.5 text-xs text-indigo-800">
          Approve them so the next batch uses their lead message. Until then every message has the same weight.
        </p>
      </div>
      <Link href={`/pm/cycles/${cycleId}/kickoff/concept`}>
        <Button size="sm" className="bg-indigo-600 text-white hover:bg-indigo-700">
          Review the client&apos;s response
        </Button>
      </Link>
    </div>
  )
}

export function ReportBatchesCard({ cycleId }: { cycleId: string }) {
  const query = useQuery({
    queryKey: ["pm", "batches", cycleId],
    queryFn: () => pmApi.getBatches(cycleId),
  })

  if (query.isPending) {
    return <div className="h-40 animate-pulse rounded-2xl border border-slate-100 bg-white" />
  }
  if (!query.data) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-white p-5 text-sm text-slate-600">
        Couldn&apos;t load the report batches.
        <Button variant="outline" size="sm" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  const overview = query.data
  const rows = batchRows(cycleId, overview)
  const next = nextRow(cycleId, overview)
  if (next) rows.push(next)
  rows.push(...finalRows(overview, rows.length + 1))

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Report batches</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600">
            {rows.length}
          </span>
        </div>
        <p className="text-xs text-slate-500">Where each part of the report stands and who is holding it</p>
      </div>
      {overview.messages_awaiting_approval && <ReviewMessagesStrip cycleId={cycleId} />}
      <ol>
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-b-0"
          >
            <span
              className={cn(
                "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                row.active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500",
              )}
            >
              {row.number}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{row.title}</span>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", row.status.tone)}>
                  {row.status.label}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{row.detail}</p>
            </div>
            {row.action && (
              <Link href={row.action.href}>
                <Button
                  size="sm"
                  variant={row.action.primary ? "default" : "outline"}
                  className={row.action.primary ? "bg-indigo-600 text-white hover:bg-indigo-700" : "border-indigo-200 text-indigo-700"}
                >
                  {row.action.label}
                </Button>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
