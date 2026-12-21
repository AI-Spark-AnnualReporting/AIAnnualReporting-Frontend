"use client"

import Link from "next/link"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { PageLoader } from "@/components/ui/spinner"
import { useReportApproval } from "@/hooks/useReportBuilder"

/**
 * Shows its children only once the report is approved.
 *
 * The server refuses every Create Design call before then, so without this a
 * direct link or a bookmark would open a screen full of errors. Shared by the
 * Templates screen and the Custom Design screen so both follow one rule.
 *
 * @param cycleId the reporting cycle
 * @param children what to show once the report is approved
 */
export function ApprovedForDesign({ cycleId, children }: { cycleId: string; children: ReactNode }) {
  const approval = useReportApproval(cycleId)

  if (approval.isLoading) return <PageLoader />

  if (!approval.data?.locked) {
    return (
      <div className="mx-auto mt-24 max-w-md space-y-4 text-center">
        <h1 className="text-lg font-semibold">Create Design isn&apos;t open yet</h1>
        <p className="text-sm text-muted-foreground">
          The report is approved first, then its design can be created.
        </p>
        <Link href={`/pm/cycles/${cycleId}/report`}>
          <Button variant="outline" size="sm">Back to the report</Button>
        </Link>
      </div>
    )
  }

  return <>{children}</>
}
