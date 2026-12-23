"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { useSaveManualInsight } from "@/hooks/useDepartmentWorkspace"
import { useAdditionalInsights, useSetInsightInclusion } from "@/hooks/useSessions"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import type { HODSession } from "@/lib/api/hod"

// The id the server gives the PM's own text among the insight cards.
const MANUAL_ID = "manual"
const MAX_LENGTH = 20000

/** The PM's own text for the draft, plus what the AI found in the documents. */
export function InsightsCard({ session, canEdit }: { session: HODSession; canEdit: boolean }) {
  const save = useSaveManualInsight(session.session_id)
  const [typed, setTyped] = useState<string | null>(null)
  const [showFound, setShowFound] = useState(false)

  const cards = session.additional_insights?.items ?? []
  const saved = cards.find((card) => card.id === MANUAL_ID)?.summary ?? ""
  const text = typed ?? saved

  const saveText = () => {
    if (typed === null || typed.trim() === saved) return
    save.mutate(typed)
  }

  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#1A1D2E]">Additional insights</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Anything the questions missed. It goes into the draft.
          </p>
        </div>
        <span role="status" className="text-xs text-slate-500">
          {save.isPending ? "Saving…" : save.isSuccess && text.trim() === saved ? "Saved" : ""}
        </span>
      </div>
      <textarea
        value={text}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={saveText}
        disabled={!canEdit}
        rows={4}
        maxLength={MAX_LENGTH}
        dir="auto"
        aria-label="Additional insights"
        className="mt-3 w-full resize-y rounded-xl border border-slate-200 p-3 text-sm leading-relaxed text-[#1A1D2E] outline-none focus:border-[#4040c8] focus:ring-2 focus:ring-[#4040c8]/20 disabled:bg-slate-50"
      />
      {save.isError && (
        <p className="mt-1 text-xs text-rose-600">
          Couldn&apos;t save this text.{" "}
          <button type="button" onClick={saveText} className="font-bold underline">Try again</button>
        </p>
      )}
      {showFound ? (
        <FoundInDocuments sessionId={session.session_id} canEdit={canEdit} />
      ) : (
        <WorkspaceButton className="mt-3" onClick={() => setShowFound(true)}>
          See what the documents add
        </WorkspaceButton>
      )}
    </section>
  )
}

/** Content the AI found in the documents that no answer used. Loaded only when
 *  asked for: the first load runs the AI. */
function FoundInDocuments({ sessionId, canEdit }: { sessionId: string; canEdit: boolean }) {
  const { data, isLoading, isError, refetch } = useAdditionalInsights(sessionId)
  const setIncluded = useSetInsightInclusion(sessionId)

  if (isLoading) {
    return (
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading the documents…
      </p>
    )
  }
  if (isError) {
    return (
      <p className="mt-3 text-xs text-rose-600">
        Couldn&apos;t read the documents.{" "}
        <button type="button" onClick={() => refetch()} className="font-bold underline">Try again</button>
      </p>
    )
  }
  const found = (data?.items ?? []).filter((item) => item.id !== MANUAL_ID)
  if (found.length === 0) {
    return <p className="mt-3 text-xs text-slate-500">Nothing extra found in the documents.</p>
  }
  return (
    <ul className="mt-3 space-y-2">
      {found.map((item) => (
        <li key={item.id}>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[#4040c8]"
              checked={item.included}
              disabled={!canEdit || setIncluded.isPending}
              onChange={(event) => setIncluded.mutate({ insightId: item.id, included: event.target.checked })}
            />
            <span className="min-w-0" dir="auto">
              <span className="block text-sm font-semibold text-[#1A1D2E]">{item.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{item.summary}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}
