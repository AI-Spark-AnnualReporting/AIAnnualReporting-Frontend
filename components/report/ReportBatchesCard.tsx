"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Layers, MessageSquareText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StartDraftOneDialog } from "@/components/report/StartDraftOneDialog"
import { pmApi, type BatchSummary, type BatchesOverview } from "@/lib/api/pm"
import { cn } from "@/lib/utils"

/* Batch delivery (Spark only): where each part of the report stands, on the
   cycle page. One row per batch, then the next batch, then the full report
   (Draft 1, then its later versions: one report, user decision 2026-12-10).
   Spec: AIAnnualReporting/.claude/plans/batch-delivery-stage-2.md and -stage-3.md */

interface Row {
  key: string
  number: number
  title: string
  status: { label: string; tone: string }
  detail: string
  /** A link, or (no href) a button that runs onClick. */
  action?: { label: string; href?: string; onClick?: () => void; primary?: boolean }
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
      // Once the client approved this batch there is nothing left to build in
      // it, so it reads like the earlier batches (Label Check run, 2026-12-17).
      action: written
        ? batch.share_status === "approved"
          ? { label: "View sections", href: `/pm/cycles/${cycleId}/build?batch=${batch.batch_no}` }
          : { label: "Open builder", href: `/pm/cycles/${cycleId}/build` }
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

/**
 * Draft 1's button: the report once assembled, the Draft 1 screen while the
 * AI has empty sections to write, otherwise the Builder (user 2026-12-10).
 */
function draftOneAction(cycleId: string, overview: BatchesOverview): Row["action"] {
  const base = `/pm/cycles/${cycleId}`
  if (overview.full_report?.report_label) return { label: "Open report", href: `${base}/report`, primary: true }
  if ((overview.full_report?.to_write ?? 0) > 0) {
    return { label: "Continue Draft 1", href: `${base}/draft-one`, primary: true }
  }
  return { label: "Open builder", href: `${base}/build`, primary: true }
}

/**
 * The full report: Draft 1, then its later versions. Analyze the drafts and
 * Start Draft 1 come first, once every department is in a batch.
 */
function fullReportRow(
  cycleId: string,
  overview: BatchesOverview,
  number: number,
  onStart: () => void,
  analyze: AnalyzeProps,
): Row {
  const approved = overview.departments.length
  const total = overview.departments_total
  const stage = overview.full_report?.stage ?? (batchesFinished(overview) ? "analyze" : "waiting")
  const row = { key: "full-report", number, title: "Full report draft" }
  if (stage === "approved") {
    return {
      ...row,
      status: { label: "Approved by client", tone: TONES.done },
      detail: "The client approved the full report.",
      action: { label: "View report", href: `/pm/cycles/${cycleId}/report` },
    }
  }
  if (stage === "draft") {
    return {
      ...row,
      status: { label: overview.full_report?.report_label || "Draft 1 in progress", tone: TONES.working },
      detail: "Write the sections still empty, then review the whole report, assemble it and share it.",
      // Once assembled the report has a version label: open the report screen.
      action: draftOneAction(cycleId, overview),
      active: true,
    }
  }
  if (stage === "start") {
    return {
      ...row,
      status: { label: "Ready", tone: TONES.working },
      detail: "The findings are confirmed. Draft 1 writes the sections still empty, with the client's last comments.",
      action: { label: "Start Draft 1", onClick: onStart, primary: true },
      active: true,
    }
  }
  if (stage === "analyze") {
    return {
      ...row,
      status: { label: "Next", tone: TONES.working },
      detail: `Every department is approved (${approved} of ${total}). Analyze the drafts first, then start Draft 1.`,
      action: {
        label: analyze.analyzing ? "Analyzing…" : analyze.findingsChecked ? "View findings" : "Analyze the drafts",
        onClick: analyze.analyzing ? undefined : analyze.onAnalyze,
        primary: true,
      },
      active: true,
    }
  }
  return {
    ...row,
    status: { label: "Not started", tone: TONES.idle },
    detail: `Opens when every department is approved and in a batch (${approved} of ${total} approved)`,
  }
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
          Approve them so the next batch uses their Primary message. Until then every message has the same weight.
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

/** Analyze the drafts, run by the cycle page (its loader and credit check). */
interface AnalyzeProps {
  findingsChecked: boolean
  analyzing: boolean
  onAnalyze: () => void
}

export function ReportBatchesCard({ cycleId, ...analyze }: { cycleId: string } & AnalyzeProps) {
  const query = useQuery({
    queryKey: ["pm", "batches", cycleId],
    queryFn: () => pmApi.getBatches(cycleId),
  })
  const [confirmStart, setConfirmStart] = useState(false)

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
  rows.push(fullReportRow(cycleId, overview, rows.length + 1, () => setConfirmStart(true), analyze))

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
      <StartDraftOneDialog cycleId={cycleId} open={confirmStart} onOpenChange={setConfirmStart} />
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
            {row.action && !row.action.href && (
              <Button
                size="sm"
                onClick={row.action.onClick}
                disabled={!row.action.onClick}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {row.action.label}
              </Button>
            )}
            {row.action?.href && (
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
