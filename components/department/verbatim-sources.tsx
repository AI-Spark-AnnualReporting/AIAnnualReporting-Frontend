"use client"

import { useInsightSources } from "@/hooks/useSessions"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/**
 * The exact document text one card was summarized from.
 *
 * Rendered for every card but fetched only for the open one — passing "" for
 * insightId disables the query (see useInsightSources), so opening a card is
 * what triggers the request. The hook must be called unconditionally, hence
 * the early return sits *after* it.
 */
export function VerbatimSources({
  sessionId,
  insightId,
  open,
  isRtl,
}: {
  sessionId: string
  insightId: string
  open: boolean
  isRtl: boolean
}) {
  const { data, isLoading, isError, error } = useInsightSources(sessionId, open ? insightId : "")

  if (!open) return null

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-4 text-sm text-slate-500">
        <Spinner className="h-4 w-4" /> Loading source text…
      </div>
    )
  }
  if (isError) {
    // 404 is not a failure: the cards were recomputed and this one no longer
    // exists. useInsightSources has already asked for a fresh list, so say what
    // is happening rather than printing an error the user can do nothing with.
    const gone = (error as { status?: number } | null)?.status === 404
    return (
      <p className={`border-t border-slate-100 px-5 py-4 text-sm ${gone ? "text-slate-500" : "text-red-600"}`}>
        {gone
          ? "These insights were rebuilt after your answers were extracted — refreshing the list."
          : "Couldn't load the source text."}
      </p>
    )
  }

  const sources = data?.sources ?? []
  if (sources.length === 0) {
    return (
      <p className="border-t border-slate-100 px-5 py-4 text-sm text-slate-500">
        No source text recorded for this card.
      </p>
    )
  }

  return (
    <div className="space-y-3 border-t border-slate-100 px-5 py-4">
      <p className="text-xs text-slate-500">
        This is the exact text from your document. If this card is included, your
        report is written from the passage below — word for word, not from the
        summary above.
      </p>
      {sources.map((src) => (
        <div key={src.chunk_id}>
          <p className="mb-1.5 text-xs font-medium text-slate-500">
            {src.document_filename} · section {src.chunk_index}
          </p>
          {/* dir alone doesn't right-align in every context, so pair it with
              text-right for Arabic — the convention used on the outline page. */}
          <div
            dir={isRtl ? "rtl" : "ltr"}
            className={cn(
              "max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700",
              isRtl && "text-right"
            )}
          >
            {src.content}
          </div>
        </div>
      ))}
    </div>
  )
}
