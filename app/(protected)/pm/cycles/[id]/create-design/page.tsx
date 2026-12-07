"use client"

import Link from "next/link"
import { use } from "react"

import { RouteGuard } from "@/components/auth/RouteGuard"
import { CreateDesignShell } from "@/components/report/create-design/CreateDesignShell"
import { Button } from "@/components/ui/button"
import { PageLoader } from "@/components/ui/spinner"
import { useReportApproval } from "@/hooks/useReportBuilder"

export default function CreateDesignPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      <ApprovedOnly cycleId={id} />
    </RouteGuard>
  )
}

/** Opens the designer only once the report is approved.
 *  The server refuses every Create Design call before then, so without this a
 *  direct link or a bookmark would open a screen full of errors. */
function ApprovedOnly({ cycleId }: { cycleId: string }) {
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

  return <CreateDesignShell cycleId={cycleId} />
}
