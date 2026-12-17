import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { QUERY_KEYS } from "@/lib/constants"
import { isTimeoutError } from "@/lib/api/client"
import { reportReviewApi, type ShareWithClientResult } from "@/lib/api/reportReview"

type MutationError = { message?: string }

/** One cache entry per report: the English report, its Arabic translation, and each batch. */
function reviewKey(cycleId: string, arabic: boolean, batch = 0) {
  if (batch) return [...QUERY_KEYS.PM_REPORT_REVIEW(cycleId), `batch_${batch}`]
  return [...QUERY_KEYS.PM_REPORT_REVIEW(cycleId), arabic ? "arabic" : "english"]
}

/** The client review state for one cycle's English report (or Arabic translation).
 *
 *  Re-read on focus and every minute: the client answers from their own
 *  browser, so nothing else would tell this page the report came back. */
export function useReportReview(cycleId: string, enabled = true, arabic = false, batch = 0) {
  return useQuery({
    queryKey: reviewKey(cycleId, arabic, batch),
    queryFn: () => reportReviewApi.state(cycleId, arabic, batch),
    enabled: enabled && !!cycleId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
}

/** Everything that changes when the report goes to, or comes back from, the client. */
function useRefreshReview(cycleId: string) {
  const qc = useQueryClient()
  return () => {
    // The prefix key covers both the English and the Arabic entry.
    qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_REPORT_REVIEW(cycleId) })
    qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_REPORT_APPROVAL(cycleId) })
    qc.invalidateQueries({ queryKey: QUERY_KEYS.PM_FINAL_REPORT(cycleId) })
    // The Report batches card and the Builder's per-batch chips read the share status.
    qc.invalidateQueries({ queryKey: ["pm", "batches", cycleId] })
  }
}

/** A batch's toast and error wording (batch delivery). */
function sharedWhat(batch: number): string {
  return batch ? `Batch ${batch}` : "the report"
}

/**
 * Share, and when the answer comes too late, check whether it went through.
 *
 * A busy server can answer after the browser gave up while the share was
 * still made. The review state then shows it with the client, link included
 * (Spark only), so that is returned as the result instead of a false error.
 */
async function shareOrFindShare(
  cycleId: string,
  body: { email: string; message?: string },
  arabic: boolean,
  batch: number,
): Promise<ShareWithClientResult> {
  try {
    return await reportReviewApi.share(cycleId, body, arabic, batch)
  } catch (err) {
    if (!isTimeoutError(err)) throw err
    const state = await reportReviewApi.state(cycleId, arabic, batch)
    const share = state.share
    const sentToThisEmail =
      !!share && share.status === "pending" && share.client_email === body.email
    if (!sentToThisEmail || !share?.url) throw err
    return { share, url: share.url, message: `Sent to ${share.client_email}.` }
  }
}

export function useShareReportWithClient(cycleId: string, arabic = false, batch = 0) {
  const refresh = useRefreshReview(cycleId)
  return useMutation({
    mutationFn: (body: { email: string; message?: string }) =>
      shareOrFindShare(cycleId, body, arabic, batch),
    onSuccess: (result) => {
      refresh()
      // A failed email still makes the link; the warning tells Spark to copy it.
      if (result.share.email_status === "failed") {
        toast.warning("The link was made but the email didn't send. Copy the link and send it yourself.")
      } else {
        toast.success(result.message)
      }
    },
    onError: (err: MutationError) =>
      toast.error(err?.message || `Couldn't share ${sharedWhat(batch)} with the client.`),
  })
}

export function useResendReportLink(cycleId: string, arabic = false, batch = 0) {
  const refresh = useRefreshReview(cycleId)
  return useMutation({
    mutationFn: () => reportReviewApi.resend(cycleId, arabic, batch),
    onSuccess: (result) => {
      refresh()
      toast.success(result.message)
    },
    onError: (err: MutationError) => toast.error(err?.message || "Couldn't resend the link."),
  })
}

/** What changed between two versions. Only fetched while Compare is open. */
export function useCompareVersions(
  cycleId: string,
  from: number | null,
  to: number | null,
  arabic = false,
) {
  return useQuery({
    queryKey: [...reviewKey(cycleId, arabic), "compare", from, to],
    queryFn: () => reportReviewApi.compare(cycleId, from as number, to as number, arabic),
    enabled: !!cycleId && from !== null && to !== null && from !== to,
  })
}

/** The batch History: every batch sent to the client, newest first. */
export function useBatchHistory(cycleId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...QUERY_KEYS.PM_REPORT_REVIEW(cycleId), "batch-history"],
    queryFn: () => reportReviewApi.batchHistory(cycleId),
    enabled: !!cycleId && enabled,
  })
}

/** What changed between two sent batches. Off while either number is null. */
export function useCompareBatches(cycleId: string, from: number | null, to: number | null) {
  return useQuery({
    queryKey: [...QUERY_KEYS.PM_REPORT_REVIEW(cycleId), "batch-compare", from, to],
    queryFn: () => reportReviewApi.compareBatches(cycleId, from as number, to as number),
    enabled: !!cycleId && from !== null && to !== null && from !== to,
  })
}

/** What changed from a sent batch to a report version. Off while either number is null.
 *  Batch 1 and Version 1 are different things, so equal numbers still compare. */
export function useCompareBatchToReport(cycleId: string, batch: number | null, version: number | null) {
  return useQuery({
    queryKey: [...QUERY_KEYS.PM_REPORT_REVIEW(cycleId), "batch-to-report-compare", batch, version],
    queryFn: () => reportReviewApi.compareBatchToReport(cycleId, batch as number, version as number),
    enabled: !!cycleId && batch !== null && version !== null,
  })
}

/** Downloads a sent batch as the designed Word file. */
export function useDownloadBatchWord(cycleId: string) {
  return useMutation({
    mutationFn: (batchNo: number) => reportReviewApi.downloadBatchWord(cycleId, batchNo),
    onError: (err: MutationError) => toast.error(err?.message || "Couldn't make the Word file."),
  })
}

export function useDownloadVersionWord(cycleId: string, arabic = false) {
  return useMutation({
    mutationFn: (versionNo: number) => reportReviewApi.downloadWord(cycleId, versionNo, arabic),
    onError: (err: MutationError) => toast.error(err?.message || "Couldn't make the Word file."),
  })
}
