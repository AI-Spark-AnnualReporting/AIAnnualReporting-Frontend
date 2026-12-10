"use client"

import { use } from "react"
import { BatchScreen } from "@/components/report/BatchScreen"

/* Batch delivery, Batch 2, 3 … N (spark_internal only). The screen is shared
   with Draft 1: see components/report/BatchScreen.tsx. */
export default function BatchPage({ params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = use(params)
  return <BatchScreen id={id} batchNo={Number(n)} />
}
