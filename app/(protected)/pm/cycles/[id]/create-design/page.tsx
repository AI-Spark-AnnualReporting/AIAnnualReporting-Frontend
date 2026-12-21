"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, use } from "react"

import { RouteGuard } from "@/components/auth/RouteGuard"
import { ApprovedForDesign } from "@/components/report/create-design/ApprovedForDesign"
import { CreateDesignShell } from "@/components/report/create-design/CreateDesignShell"
import { DesignModeChoice } from "@/components/report/create-design/DesignModeChoice"
import { PageLoader } from "@/components/ui/spinner"

export default function CreateDesignPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return (
    <RouteGuard allowedRoles={["project_manager", "admin"]}>
      <ApprovedForDesign cycleId={id}>
        {/* useSearchParams needs a Suspense boundary in the App Router. */}
        <Suspense fallback={<PageLoader />}>
          <TemplatesOrChoice cycleId={id} />
        </Suspense>
      </ApprovedForDesign>
    </RouteGuard>
  )
}

/**
 * Asks "templates or custom?" every time Create Design opens. Templates puts
 * `?mode=templates` in the address, so a refresh stays on the templates screen
 * instead of asking again.
 *
 * @param cycleId the reporting cycle
 */
function TemplatesOrChoice({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const mode = useSearchParams().get("mode")
  const base = `/pm/cycles/${cycleId}/create-design`

  if (mode === "templates") return <CreateDesignShell cycleId={cycleId} />

  return (
    <DesignModeChoice
      cycleId={cycleId}
      onUseTemplates={() => router.replace(`${base}?mode=templates`)}
      onCreateCustom={() => router.push(`${base}/custom`)}
    />
  )
}
