"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { pmApi } from "@/lib/api/pm"
import type { ApiError } from "@/lib/api/client"
import { QUERY_KEYS } from "@/lib/constants"

/* Batch delivery: the "Start Draft 1?" pop-up, used on the cycle page's Report
   batches card and on the findings page (plan batch-delivery-stage-3.md).
   Starting Draft 1 stops new departments and closes the batches, then opens
   the Draft 1 screen. */
export function StartDraftOneDialog({
  cycleId,
  open,
  onOpenChange,
}: {
  cycleId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const qc = useQueryClient()
  const router = useRouter()
  const [starting, setStarting] = useState(false)

  /** Start Draft 1, then open its screen. */
  const startDraftOne = async () => {
    setStarting(true)
    try {
      await pmApi.startDraftOne(cycleId)
    } catch (err) {
      toast.error((err as ApiError)?.message || "Couldn't start Draft 1. Try again.")
      setStarting(false)
      return
    }
    // Dropped, not just refreshed: the Draft 1 screen must not read the old
    // "not started" copy, or it sends the PM back to the cycle page (bug 2026-12-10).
    qc.removeQueries({ queryKey: ["pm", "batches", cycleId] })
    qc.invalidateQueries({ queryKey: QUERY_KEYS.BUILD_READINESS(cycleId) })
    qc.invalidateQueries({ queryKey: ["pm", "cycle", cycleId] })
    router.push(`/pm/cycles/${cycleId}/draft-one`)
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !starting && onOpenChange(next)}
      title="Start Draft 1?"
      description="Draft 1 is the full report. After this no department can be added, and no more batches are made. Every section can be edited in the Report Builder."
      confirmLabel="Yes, start Draft 1"
      variant="default"
      isLoading={starting}
      onConfirm={startDraftOne}
    />
  )
}
