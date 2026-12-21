"use client"

import { use } from "react"

import { RouteGuard } from "@/components/auth/RouteGuard"
import { ApprovedForDesign } from "@/components/report/create-design/ApprovedForDesign"
import { CustomDesignScreen } from "@/components/report/custom-design/CustomDesignScreen"

/**
 * Create Design → Custom design: a design concept made with an AI creative
 * director and art director. Same access rule as the Templates side.
 *
 * Plan: Centriton/.claude/plans/custom-design-entry-basic-ui.md
 */
export default function CustomDesignPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      <ApprovedForDesign cycleId={id}>
        <CustomDesignScreen cycleId={id} />
      </ApprovedForDesign>
    </RouteGuard>
  )
}
