"use client"

import Link from "next/link"
import { AlertCircle, ClipboardList } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/AuthContext"
import { useBuildReadiness } from "@/hooks/useReportBuilder"

/** Where departments are picked for a section, and what the button says. */
function chooseDepartments(cycleId: string, inBatches: boolean, draftOneStarted: boolean) {
  const base = `/pm/cycles/${cycleId}`
  if (!inBatches) {
    return { href: `${base}/plan`, label: "Go to Review Plan", where: "on the Review Plan screen" }
  }
  if (draftOneStarted) {
    return { href: `${base}/draft-one`, label: "Choose departments in Draft 1", where: "in Draft 1" }
  }
  return { href: base, label: "Go to Report batches", where: "when you make the next batch" }
}

/** Shown on a section that has no department to write it from. A report built
 *  in batches has no Review Plan screen: only Spark picks its departments. */
export function NoSourceAssigned({ cycleId, before }: { cycleId: string; before: string }) {
  const { user } = useAuth()
  const { data: readiness } = useBuildReadiness(cycleId)
  const inBatches = readiness?.delivery_mode === "batches"
  const sparkOnly = inBatches && user?.role !== "spark_internal"
  const { href, label, where } = chooseDepartments(cycleId, inBatches, !!readiness?.plan_locked)

  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50">
        <AlertCircle className="h-7 w-7 text-amber-500" />
      </div>
      <h2 className="text-lg font-bold text-slate-900 mb-1.5">No source assigned</h2>
      <p className="text-sm text-slate-500 mb-5 max-w-md">
        {sparkOnly
          ? "Spark chooses the departments for this section."
          : `Choose its departments ${where} before ${before}.`}
      </p>
      {!sparkOnly && readiness && (
        <Link href={href}>
          <Button className="bg-indigo-600 text-white hover:bg-indigo-700">
            <ClipboardList className="h-4 w-4 mr-2" />
            {label}
          </Button>
        </Link>
      )}
    </div>
  )
}
