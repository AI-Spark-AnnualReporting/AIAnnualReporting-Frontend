"use client"

import { useState } from "react"
import { Check, ChevronDown, Loader2, Plus, Sparkles } from "lucide-react"
import { VerbatimSources } from "@/components/department/verbatim-sources"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAdditionalInsights, useSetInsightInclusion } from "@/hooks/useSessions"
import type { Session } from "@/types"
import { isSessionSubmitted } from "@/lib/session"
import { cn } from "@/lib/utils"

/**
 * The "Additional Insights" button, as on the department's own answer page: a
 * spinner while the AI checks the documents, a dot when it found something.
 * It opens the cards: content from the documents that no answer used, each
 * with Include / Included and the exact source text behind it.
 */
export function InsightsButton({ session, canEdit }: { session: Session; canEdit: boolean }) {
  const sessionId = session.session_id
  const [open, setOpen] = useState(false)
  const { data, isLoading, isFetching, isError } = useAdditionalInsights(sessionId)
  const isRtl = (session.content_language ?? "english") === "arabic"
  // isFetching, not only isLoading: after an upload the old list is still
  // cached while the new one is read, and must not show as the answer.
  const isChecking = isLoading || isFetching
  const items = data?.items ?? []
  const hasCards = !!data?.has_content && items.length > 0

  return (
    <>
      <span className="relative inline-flex">
        <WorkspaceButton
          onClick={() => setOpen(true)}
          title={
            isChecking
              ? "Checking the documents for content that wasn't used in any answer…"
              : "Content from the documents that wasn't used in any answer"
          }
        >
          {isChecking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Additional Insights
        </WorkspaceButton>
        {/* Held back while checking: the old result may no longer be true. */}
        {hasCards && !isChecking && (
          <span aria-label="Insights found" className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#4040c8] ring-2 ring-white" />
        )}
      </span>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col rounded-2xl border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-slate-900">
              Additional Insights — {session.department_name}
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              {/* A sent department keeps its older cards, which can be about
                  other departments, so it does not say "about this department". */}
              {isSessionSubmitted(session.status) ? "Content" : "Content about this department"} from the uploaded documents that wasn&apos;t used in the answers, but could
              still strengthen this report. Included cards go into the draft.
            </DialogDescription>
          </DialogHeader>
          <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
            <InsightsBody
              sessionId={sessionId}
              items={items}
              hasContent={data?.has_content ?? false}
              isChecking={isChecking}
              isError={isError}
              canEdit={canEdit}
              isRtl={isRtl}
            />
          </div>
          <DialogFooter>
            <WorkspaceButton onClick={() => setOpen(false)}>Close</WorkspaceButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

type InsightItem = NonNullable<ReturnType<typeof useAdditionalInsights>["data"]>["items"][number]

/** The checking line, the error, the empty line, or the cards. */
function InsightsBody({
  sessionId, items, hasContent, isChecking, isError, canEdit, isRtl,
}: {
  sessionId: string
  items: InsightItem[]
  hasContent: boolean
  isChecking: boolean
  isError: boolean
  canEdit: boolean
  isRtl: boolean
}) {
  // One card's source open at a time: the passages are long, and two open at
  // once are hard to tell apart (same as the department's page).
  const [openSourceId, setOpenSourceId] = useState<string | null>(null)

  if (isChecking) {
    return (
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Checking the documents for content that wasn&apos;t used in any answer…
      </p>
    )
  }
  if (isError) {
    return <p className="text-xs text-rose-600">Couldn&apos;t load additional insights. Please try again later.</p>
  }
  if (!hasContent || items.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        Nothing extra found for this department. The uploaded documents have nothing more about it that isn&apos;t already in the answers.
      </p>
    )
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id}>
          <InsightItemCard
            sessionId={sessionId}
            item={item}
            canEdit={canEdit}
            isRtl={isRtl}
            showSource={openSourceId === item.id}
            onToggleSource={() => setOpenSourceId((open) => (open === item.id ? null : item.id))}
          />
        </li>
      ))}
    </ul>
  )
}

/** One card: title, topic, summary, Include button and its source text. */
function InsightItemCard({
  sessionId, item, canEdit, isRtl, showSource, onToggleSource,
}: {
  sessionId: string
  item: InsightItem
  canEdit: boolean
  isRtl: boolean
  showSource: boolean
  onToggleSource: () => void
}) {
  const setInclusion = useSetInsightInclusion(sessionId)
  const isPending = setInclusion.isPending
  const hasSource = (item.source_chunk_ids?.length ?? 0) > 0

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0" dir="auto">
            <h3 className="text-sm font-semibold text-[#1A1D2E]">{item.title}</h3>
            {item.relates_to && (
              <span className="mt-1 inline-block rounded-full bg-[#4040c8]/5 px-2 py-0.5 text-[11px] font-medium text-[#4040c8]">
                {item.relates_to}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={isPending || !canEdit}
            onClick={() => setInclusion.mutate({ insightId: item.id, included: !item.included })}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              item.included
                ? "bg-[#4040c8] text-white hover:bg-[#3535b5]"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {!isPending && item.included && <><Check className="h-3.5 w-3.5" /> Included</>}
            {!isPending && !item.included && <><Plus className="h-3.5 w-3.5" /> Include</>}
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600" dir="auto">{item.summary}</p>
      </div>

      {/* Only when the card names its source: better nothing than a wrong passage. */}
      {hasSource && (
        <>
          <button
            type="button"
            onClick={onToggleSource}
            aria-expanded={showSource}
            className="flex w-full items-center gap-1.5 border-t border-slate-100 px-4 py-2 text-start text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-700"
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showSource && "rotate-180")} />
            {showSource ? "Hide" : "Show"} verbatim source
            {item.source_chunk_ids.length > 1 && ` (${item.source_chunk_ids.length} excerpts)`}
          </button>
          <VerbatimSources sessionId={sessionId} insightId={item.id} open={showSource} isRtl={isRtl} />
        </>
      )}
    </div>
  )
}
