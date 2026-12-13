"use client"

import { use } from "react"

import { RouteGuard } from "@/components/auth/RouteGuard"
import { DigitalReportShell } from "@/components/report/digital-report/DigitalReportShell"

/**
 * The Digital report screen of one cycle (opened from Create Design).
 *
 * Not held back until approval like Create Design: the Pages tab (the old
 * "Web" screen) never was, and the server refuses a preview build of an
 * unapproved report with a message the Preview tab shows.
 */
export default function DigitalReportPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      {/* Keyed by cycle: moving to another cycle's page starts clean, so one
          cycle's preview can never show under another's name. */}
      <DigitalReportShell key={id} cycleId={id} />
    </RouteGuard>
  )
}
