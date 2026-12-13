/**
 * Queries and mutations for the digital report's sitemap (the "Pages" tab).
 *
 * Both mutations put the answer straight into the cache, so the screen shows
 * the new sitemap without a second request.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { webSitemapApi, type WebSitemap, type WebSitemapResponse } from "@/lib/api/webSitemap"
import { QUERY_KEYS } from "@/lib/constants"

/** The saved sitemap and the report's sections. A 422 means "not assembled yet". */
export function useWebSitemap(cycleId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.PM_CYCLE_WEB_SITEMAP(cycleId),
    queryFn: () => webSitemapApi.get(cycleId),
    enabled: !!cycleId,
    retry: false,
  })
}

/** Make a fresh AI sitemap (replaces the saved one). */
export function useCreateSitemapDraft(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => webSitemapApi.createDraft(cycleId),
    onSuccess: (data) => {
      qc.setQueryData(QUERY_KEYS.PM_CYCLE_WEB_SITEMAP(cycleId), data)
    },
    onError: (err: MutationError) => toast.error(readError(err, "Could not create the sitemap")),
  })
}

/** Save the edited sitemap. */
export function useSaveSitemap(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (sitemap: WebSitemap) => webSitemapApi.save(cycleId, sitemap),
    onSuccess: (data) => {
      qc.setQueryData<WebSitemapResponse>(QUERY_KEYS.PM_CYCLE_WEB_SITEMAP(cycleId), (old) =>
        old ? { ...old, sitemap: data.sitemap } : old,
      )
      toast.success("Sitemap saved")
    },
    onError: (err: MutationError) => toast.error(readError(err, "Could not save the sitemap")),
  })
}

/**
 * The sitemap the PM is editing, next to the one the server has.
 *
 * Edits live in `draft` until Save; `saved` is what the server holds, and
 * comparing the two is the "unsaved changes" check. Closing or reloading the
 * browser tab with unsaved edits asks first.
 *
 * @param cycleId the reporting cycle
 * @returns the query, the draft and its setter, `dirty`, and the two mutations
 */
export function useSitemapDraft(cycleId: string) {
  const query = useWebSitemap(cycleId)
  const createDraft = useCreateSitemapDraft(cycleId)
  const save = useSaveSitemap(cycleId)

  const saved = query.data?.sitemap ?? null
  const sections = query.data?.sections ?? []
  const [draft, setDraft] = useState<WebSitemap | null>(saved)

  // Start editing again from whatever the server now holds (first load, a new
  // AI draft, or a save). Done during render rather than in an effect, so
  // there is never a frame showing the old draft (React's "adjusting state
  // when a prop changes" pattern; this repo's lint rejects setState in effects).
  const [seenSaved, setSeenSaved] = useState(saved)
  if (seenSaved !== saved) {
    setSeenSaved(saved)
    setDraft(saved)
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  useEffect(() => {
    if (!dirty) return
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [dirty])

  return { query, saved, sections, draft, setDraft, dirty, createDraft, save }
}

/** Everything the Pages tab needs, as useSitemapDraft returns it. */
export type SitemapDraft = ReturnType<typeof useSitemapDraft>
