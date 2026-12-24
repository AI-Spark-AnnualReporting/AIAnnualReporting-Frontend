"use client"

import { EventTime } from "@/components/ui/event-time"
import { useState } from "react"
import Link from "next/link"
import { Check, CheckCircle2, ChevronRight, Pencil, RotateCcw, Trash2, X } from "lucide-react"

import { useResolveFinding } from "@/hooks/useReportBuilder"
import type { DraftFinding, FindingSide } from "@/lib/api/pm"
import { cn } from "@/lib/utils"

/* The list of things to check before building the report.
 *
 * This is the last point where a correction still reaches the report: every
 * downstream consumer reads a department's final_submission, and the PM edits
 * that text here. Each department's HOD approves without seeing any other
 * department's draft, so a figure that contradicts another department is
 * invisible until all of them sit together — which is here.
 *
 * Open findings as cards, the handled ones folded under "Done". Running the
 * analysis, the loader and the page header belong to
 * the page that renders this. */

const KIND_LABEL: Record<DraftFinding["kind"], string> = {
  invented_claim: "Unsupported claim",
  figure_conflict: "Figures disagree",
}

// "open" carries no note — it is the branch that still shows action buttons —
// but it stays in the map so indexing by the full status union stays type-safe.
const STATUS_NOTE: Record<DraftFinding["status"], string> = {
  open: "",
  corrected: "Corrected",
  removed: "Sentence removed",
  accepted: "Marked correct",
}

// A removal took text out of the report, so it reads as a deletion rather than
// as a job done. The other two settled a finding without losing anything.
const STATUS_TONE: Record<DraftFinding["status"], string> = {
  open: "",
  corrected: "text-emerald-700",
  removed: "text-rose-600",
  accepted: "text-emerald-700",
}

/* One sentence stating the disagreement in words, built from the values we now
   hold. "Both are company-wide figures, so they should agree" is the part that
   makes a finding actionable — a department-level figure would never have been
   flagged, so seeing that spelled out tells the PM when the model got the scope
   wrong and they can clear it. */
function conflictSummary(finding: DraftFinding): string | null {
  if (finding.kind !== "figure_conflict" || finding.sides.length < 2) return null

  const stated = finding.sides
    .filter((s) => s.value)
    .map((s) => `${s.department} states ${s.value}`)
  if (stated.length < 2) return null

  const period = finding.sides.find((s) => s.period)?.period
  const allCompany = finding.sides.every((s) => s.scope === "company")

  const scopeNote = allCompany
    ? " Both are company-wide figures, so they should agree."
    : ""
  const periodNote = period ? ` for ${period}` : ""

  return `${stated.join("; ")}${periodNote}.${scopeNote}`
}

/* What the sentence says in the report right now. A corrected finding keeps the
   original in `side.sentence` as its audit record, so the live text lives on
   the resolution. */
function currentText(finding: DraftFinding, side: FindingSide): string {
  const res = finding.resolution
  if (!res || res.session_id !== side.session_id) return side.sentence
  if (res.action === "edited" && res.to) return res.to
  return side.sentence
}

/* Whether this side's sentence was replaced, so the original is worth showing
   underneath. "Accepted" changed nothing, so it is not. */
function wasRewritten(finding: DraftFinding, side: FindingSide): boolean {
  const res = finding.resolution
  if (!res || res.session_id !== side.session_id) return false
  return res.action === "edited"
}

/* Whether this side's sentence was taken out of the report entirely. */
function wasRemoved(finding: DraftFinding, side: FindingSide): boolean {
  const res = finding.resolution
  if (!res || res.session_id !== side.session_id) return false
  return res.action === "removed"
}

/** What the panel's cards and rows need to change a finding. */
interface FindingActions {
  locked: boolean
  editingKey: string | null
  draftText: string
  setDraftText: (text: string) => void
  startEdit: (finding: DraftFinding, side: FindingSide) => void
  cancelEdit: () => void
  submitEdit: (finding: DraftFinding, side: FindingSide) => void
  removeSentence: (finding: DraftFinding, side: FindingSide) => void
  accept: (finding: DraftFinding) => void
  undo: (finding: DraftFinding) => void
}

/** The key of one side being edited: two sides of one conflict can't both open. */
function sideKey(finding: DraftFinding, side: FindingSide): string {
  return `${finding.id}::${side.session_id}`
}

export function DraftFindingsPanel({
  cycleId,
  findings,
  locked = false,
}: {
  cycleId: string
  findings: DraftFinding[]
  // Once the PM has consented and opened the builder this is a record, not a
  // workspace: the findings and what he did to each still render in full, but
  // nothing can be changed. The server refuses these writes too — hiding the
  // buttons alone would leave the endpoints open.
  locked?: boolean
}) {
  const resolve = useResolveFinding(cycleId)

  // Which side is being edited, keyed "findingId::sessionId".
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [draftText, setDraftText] = useState("")

  const startEdit = (finding: DraftFinding, side: FindingSide) => {
    setEditingKey(sideKey(finding, side))
    setDraftText(side.sentence)
  }

  const cancelEdit = () => {
    setEditingKey(null)
    setDraftText("")
  }

  const submitEdit = (finding: DraftFinding, side: FindingSide) => {
    if (!draftText.trim()) return
    resolve.mutate({
      findingId: finding.id,
      payload: {
        action: "edited",
        session_id: side.session_id,
        sentence: draftText.trim(),
      },
    })
    // Closed here rather than on the server's reply: the edit is already on
    // screen, and the write is queued behind any earlier click.
    cancelEdit()
  }

  const removeSentence = (finding: DraftFinding, side: FindingSide) =>
    resolve.mutate({
      findingId: finding.id,
      payload: { action: "removed", session_id: side.session_id },
    })

  const accept = (finding: DraftFinding) =>
    resolve.mutate({ findingId: finding.id, payload: { action: "accepted" } })

  const undo = (finding: DraftFinding) =>
    resolve.mutate({ findingId: finding.id, payload: { action: "undo" } })

  const actions: FindingActions = {
    locked, editingKey, draftText, setDraftText,
    startEdit, cancelEdit, submitEdit, removeSentence, accept, undo,
  }

  // Open findings first, then the handled ones folded away. Each keeps its
  // position in the full list for its React key: cycles analyzed before the
  // numbering fix hold two findings with one id.
  const open: { finding: DraftFinding; index: number }[] = []
  const done: { finding: DraftFinding; index: number }[] = []
  findings.forEach((finding, index) => {
    if (finding.status === "open") open.push({ finding, index })
    else done.push({ finding, index })
  })

  // The page scrolls under its pinned header, so the list grows with it.
  return (
    <div className="space-y-3 pb-10">
      {open.length > 0 && (
        <h2 className="pt-1 text-sm font-extrabold text-[#1A1D2E]">
          To check <span className="font-semibold text-slate-400">· {open.length}</span>
        </h2>
      )}
      {open.map(({ finding, index }, position) => (
        <OpenFindingCard
          key={`${finding.id}:${index}`}
          finding={finding}
          position={position + 1}
          total={open.length}
          actions={actions}
        />
      ))}
      {done.length > 0 && (
        <DoneSection done={done} actions={actions} />
      )}
    </div>
  )
}

/** One finding still to check: what is wrong, the sentence(s), and the actions. */
function OpenFindingCard({
  finding, position, total, actions,
}: {
  finding: DraftFinding
  position: number
  total: number
  actions: FindingActions
}) {
  const summary = conflictSummary(finding)
  const isEditing = finding.sides.some((side) => actions.editingKey === sideKey(finding, side))
  // One sentence: its Edit and Remove sit in the card's own action row.
  const single = finding.sides.length === 1 ? finding.sides[0] : null
  const canRemove = finding.kind === "invented_claim"

  return (
    <article
      className={cn(
        "space-y-3 rounded-2xl border bg-white p-5",
        isEditing ? "border-[#4040c8]/40 ring-4 ring-[#4040c8]/10" : "border-slate-200",
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
          {KIND_LABEL[finding.kind]}
        </span>
        <span className="text-sm font-bold text-[#1A1D2E]">{finding.label}</span>
        <span className="ml-auto text-xs text-slate-400">
          {position} of {total}{isEditing ? " · editing" : ""}
        </span>
      </div>
      {finding.detail && <p className="text-sm text-slate-600">{finding.detail}</p>}
      {summary && <p className="text-sm text-slate-600">{summary}</p>}

      <div className={cn("grid gap-3", finding.sides.length > 1 && "sm:grid-cols-2")}>
        {finding.sides.map((side) => (
          <SideBox
            key={side.session_id}
            finding={finding}
            side={side}
            actions={actions}
            showButtons={!single}
            canRemove={canRemove}
          />
        ))}
      </div>

      {!actions.locked && !isEditing && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => actions.accept(finding)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <Check className="h-3.5 w-3.5" /> Looks right
          </button>
          {single && (
            <SideButtons finding={finding} side={single} actions={actions} canRemove={canRemove} />
          )}
        </div>
      )}
    </article>
  )
}

/** One department's sentence in a finding, or the box to correct it. */
function SideBox({
  finding, side, actions, showButtons, canRemove,
}: {
  finding: DraftFinding
  side: FindingSide
  actions: FindingActions
  /** Edit / Remove on this box (a finding with several sentences). */
  showButtons: boolean
  canRemove: boolean
}) {
  const isEditing = actions.editingKey === sideKey(finding, side)
  const inputId = `finding-edit-${finding.id}-${side.session_id}`

  return (
    <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/pm/sessions/${side.session_id}`}
          className="text-xs font-bold text-[#4040c8] hover:underline"
        >
          {side.department}
        </Link>
        {side.value && (
          <span className="rounded-md bg-white px-2 py-0.5 text-xs font-bold text-slate-600">
            {side.value}
          </span>
        )}
      </div>

      {isEditing ? (
        <>
          <label htmlFor={inputId} className="block pt-1 text-xs font-bold text-slate-500">
            Corrected sentence
          </label>
          <textarea
            id={inputId}
            value={actions.draftText}
            onChange={(e) => actions.setDraftText(e.target.value)}
            rows={3}
            autoFocus
            className="w-full resize-y rounded-lg border border-[#4040c8] bg-white p-3 text-sm leading-relaxed text-slate-800 outline-none focus:ring-2 focus:ring-[#4040c8]/20"
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              onClick={actions.cancelEdit}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button
              onClick={() => actions.submitEdit(finding, side)}
              disabled={!actions.draftText.trim()}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#4040c8] px-4 text-xs font-bold text-white hover:bg-[#3535a8] disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </>
      ) : (
        <>
          <SentenceText finding={finding} side={side} />
          {side.question && (
            <p className="text-xs text-slate-500">Answering: &ldquo;{side.question}&rdquo;</p>
          )}
          {showButtons && !actions.locked && finding.status === "open" && (
            <div className="flex flex-wrap gap-2 pt-1">
              <SideButtons finding={finding} side={side} actions={actions} canRemove={canRemove} />
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Edit, and Remove sentence for an unsupported claim. Removal is only for
 *  invented claims: deleting one side of a disagreement hides the conflict
 *  instead of settling it. */
function SideButtons({
  finding, side, actions, canRemove,
}: {
  finding: DraftFinding
  side: FindingSide
  actions: FindingActions
  canRemove: boolean
}) {
  return (
    <>
      <button
        onClick={() => actions.startEdit(finding, side)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
      >
        <Pencil className="h-3.5 w-3.5" /> Edit
      </button>
      {canRemove && (
        <button
          onClick={() => actions.removeSentence(finding, side)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
        >
          <Trash2 className="h-3.5 w-3.5" /> Remove sentence
        </button>
      )}
    </>
  )
}

/* What the sentence says in the report now. After a correction the finding
   still stores the sentence as it was when flagged (the audit record), so the
   live text shows with the original underneath. A removed sentence is no
   longer in the report at all, so only the struck record of it shows. */
function SentenceText({ finding, side }: { finding: DraftFinding; side: FindingSide }) {
  if (wasRemoved(finding, side)) {
    return (
      <p className="text-sm leading-relaxed text-slate-400 line-through">&ldquo;{side.sentence}&rdquo;</p>
    )
  }
  return (
    <>
      <p className="text-sm leading-relaxed text-slate-700">&ldquo;{currentText(finding, side)}&rdquo;</p>
      {wasRewritten(finding, side) && (
        <p className="text-xs text-slate-400">was: &ldquo;{side.sentence}&rdquo;</p>
      )}
    </>
  )
}

/** The handled findings, folded: one short row each, to look back or undo. */
function DoneSection({
  done, actions,
}: {
  done: { finding: DraftFinding; index: number }[]
  actions: FindingActions
}) {
  return (
    <details open className="group mt-2 rounded-2xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3.5 text-sm font-extrabold text-[#1A1D2E]">
        <span className="flex items-center gap-2">
          <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-90" />
          Done <span className="font-semibold text-slate-400">· {done.length}</span>
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {actions.locked ? "What was done to each" : "Look back or undo"}
        </span>
      </summary>
      <div className="divide-y divide-slate-100 border-t border-slate-100">
        {done.map(({ finding, index }) => (
          <DoneRow key={`${finding.id}:${index}`} finding={finding} actions={actions} />
        ))}
      </div>
    </details>
  )
}

/** One handled finding: its sentence(s), what was done and when, and Undo. */
function DoneRow({ finding, actions }: { finding: DraftFinding; actions: FindingActions }) {
  const removed = finding.status === "removed"
  return (
    <div className="flex flex-wrap items-start gap-3 px-5 py-3">
      {removed ? (
        <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      )}
      <div className="min-w-0 flex-[999_1_360px] space-y-1">
        <p className="text-xs font-semibold text-slate-500">
          {KIND_LABEL[finding.kind]} · {finding.label}
        </p>
        {finding.sides.map((side) => (
          <div key={side.session_id}>
            <SentenceText finding={finding} side={side} />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <p className={cn("text-xs font-semibold", STATUS_TONE[finding.status])}>
          {STATUS_NOTE[finding.status]}
          {finding.resolution?.at && <> · <EventTime value={finding.resolution.at} withTime /></>}
        </p>
        {!actions.locked && (
          <button
            onClick={() => actions.undo(finding)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Undo
          </button>
        )}
      </div>
    </div>
  )
}
