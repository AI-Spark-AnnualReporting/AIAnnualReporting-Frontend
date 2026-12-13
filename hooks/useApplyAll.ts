"use client"

/**
 * "Apply to all" on the Create Design screen: start a run, follow it, stop
 * it, undo it.
 *
 * The run's progress is read from the DATABASE by the status route, so any
 * server process answers the same, and a run started before a page refresh
 * (or in another tab) is found again on the first read. The screen polls
 * only while a run is going. Each time more sections have finished, the
 * screen's design data is read again, so a finished section shows (and can
 * be opened) straight away.
 *
 * Plan: Centriton/.claude/plans/custom-template-apply-to-all.md
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { usePatchSectionDesign } from "@/hooks/useCreateDesign"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { createDesignApi, type ApplyAllStatus, type CustomPaper } from "@/lib/api/createDesign"
import { finishedCount, isRunning } from "@/lib/applyToAll"
import { QUERY_KEYS } from "@/lib/constants"

/** How often the status is read while a run is going. */
const POLL_MS = 5000

/** The status query's key. */
export function applyAllKey(cycleId: string) {
  return ["pm", "cycle", cycleId, "apply-all"] as const
}

/**
 * The cycle's latest run. `onFinished` is called once when a run this
 * screen saw going comes to an end (done or stopped) — not for a run that
 * was already over when the screen opened.
 */
export function useApplyAllStatus(
  cycleId: string,
  onFinished?: (status: ApplyAllStatus) => void,
) {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: applyAllKey(cycleId),
    queryFn: () => createDesignApi.applyAllStatus(cycleId),
    enabled: !!cycleId,
    refetchInterval: (q) => (isRunning(q.state.data) ? POLL_MS : false),
    refetchOnWindowFocus: true,
    retry: false,
  })

  // In a ref, so a new callback each render never re-runs the effect below.
  const finishedRef = useRef(onFinished)
  useEffect(() => {
    finishedRef.current = onFinished
  }, [onFinished])

  // What the previous read said, to tell what changed since.
  const seen = useRef<{ runId?: string; finished: number; status: string } | null>(null)
  useEffect(() => {
    const status = query.data
    if (!status || status.status === "idle") return
    const finished = finishedCount(status)
    const before = seen.current
    seen.current = { runId: status.run_id, finished, status: status.status }
    // The first read of a run: nothing has changed yet as far as this screen knows.
    if (!before || before.runId !== status.run_id) return
    if (finished !== before.finished || before.status !== status.status) {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_CYCLE_CREATE_DESIGN(cycleId) })
    }
    if (before.status === "running" && status.status !== "running") {
      finishedRef.current?.(status)
    }
  }, [query.data, qc, cycleId])

  return query
}

/** Start a run. The status is read again at once, so the banner shows it. */
export function useStartApplyAll(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sectionCode, paper, sectionCodes }: {
      sectionCode: string
      paper: CustomPaper
      sectionCodes: string[]
    }) => createDesignApi.startApplyAll(cycleId, sectionCode, paper, sectionCodes),
    onSuccess: () => void qc.invalidateQueries({ queryKey: applyAllKey(cycleId) }),
    onError: (err: MutationError) =>
      toast.error(readError(err, "Could not start applying the design")),
  })
}

/** Ask the run to start no more sections. */
export function useStopApplyAll(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (runId: string) => createDesignApi.stopApplyAll(cycleId, runId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: applyAllKey(cycleId) }),
    onError: (err: MutationError) => toast.error(readError(err, "Could not stop the run")),
  })
}

/** Undo a run on every section it changed, or on some. Patches each restored section in. */
export function useUndoApplyAll(cycleId: string) {
  const qc = useQueryClient()
  const patchDesign = usePatchSectionDesign(cycleId)
  return useMutation({
    mutationFn: ({ runId, sectionCodes }: { runId: string; sectionCodes?: string[] }) =>
      createDesignApi.undoApplyAll(cycleId, runId, sectionCodes),
    onSuccess: (res) => {
      for (const [sectionCode, design] of Object.entries(res.sections)) {
        patchDesign(sectionCode, design)
      }
      void qc.invalidateQueries({ queryKey: applyAllKey(cycleId) })
    },
    onError: (err: MutationError) => toast.error(readError(err, "Could not undo")),
  })
}
