"use client"

import { use } from "react"
import { BatchScreen } from "@/components/report/BatchScreen"
import { DRAFT_ONE } from "@/lib/api/pm"

/* Batch delivery, Draft 1 (spark_internal only): write the sections still
   unwritten once every department is in. Same screen as Batch N
   (plan batch-delivery-stage-3.md). */
export default function DraftOnePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <BatchScreen id={id} batchNo={DRAFT_ONE} />
}
