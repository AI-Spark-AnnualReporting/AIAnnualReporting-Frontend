"use client"

import { use, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, CheckCircle2, FileText, Layers, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageLoader } from "@/components/ui/spinner"
import { KickoffStepper } from "@/components/pm/kickoff-stepper"
import { useAuth } from "@/contexts/AuthContext"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useCycleShares } from "@/hooks/useShare"
import { kickedOffWithoutClient } from "@/lib/api/share"
import { pmApi } from "@/lib/api/pm"
import { cn } from "@/lib/utils"
import type { ApiError } from "@/lib/api/client"
import type { DeliveryMode } from "@/types"

/* Batch delivery, step 1 (spark_internal only): after kickoff, choose how to
   build the report. "Whole report at once" is today's flow; "In batches" goes
   on to pick the Batch 1 sections. Spec: AIAnnualReporting/.claude/plans/
   batch-delivery-stage-1.md. Every other role is sent to the cycle page. */
export default function KickoffDonePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const router = useRouter()
  const qc = useQueryClient()
  const { user } = useAuth()
  const isSpark = user?.role === "spark_internal"
  const { data: pmData, isLoading } = usePMCycleDashboard(id)
  const sharesQuery = useCycleShares(isSpark ? id : "")
  const [picked, setPicked] = useState<DeliveryMode | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (user && !isSpark) router.replace(`/pm/cycles/${id}`)
  }, [user, isSpark, router, id])

  if (!user || !isSpark || isLoading) return <PageLoader />

  const savedMode = (pmData as { cycle?: { delivery_mode?: DeliveryMode | null } } | undefined)
    ?.cycle?.delivery_mode ?? null
  const choice = picked ?? savedMode
  const withoutClient = kickedOffWithoutClient(sharesQuery.data?.areas)

  const onContinue = async () => {
    if (!choice || saving) return
    setSaving(true)
    try {
      await pmApi.setDeliveryMode(id, choice)
      // Wait for the fresh cycle: the next page reads its mode from this
      // cache, and the old "not chosen" value would send Spark straight back.
      await qc.invalidateQueries({ queryKey: ["pm", "cycle", id] })
      router.push(choice === "batches" ? `/pm/cycles/${id}/batch-1` : `/pm/cycles/${id}`)
    } catch (err) {
      toast.error((err as ApiError)?.message || "Couldn't save your choice. Try again.")
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-6 py-2">
      <KickoffStepper current={4} />

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="text-center">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-600">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-foreground">
            Kickoff approved. How do you want to build this report?
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {withoutClient
              ? "You kicked off before the client signed off. The strategic brief, areas of focus and concept messages are not approved by the client yet."
              : "The strategic brief, areas of focus and concept messages are approved by the client."}
          </p>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <ModeCard
            selected={choice === "all_at_once"}
            onSelect={() => setPicked("all_at_once")}
            icon={<FileText className="h-5 w-5" />}
            title="Whole report at once"
            subtitle="The flow you use today."
            points={[
              "Department questions go out",
              "Report Builder opens once every department is approved",
              "One client review of the full report",
            ]}
          />
          <ModeCard
            selected={choice === "batches"}
            onSelect={() => setPicked("batches")}
            icon={<Layers className="h-5 w-5" />}
            title="In batches"
            subtitle="Start writing now, finish as departments report in."
            points={[
              "Report Builder opens immediately",
              "Department questions go to the HODs in parallel",
              "Client approves each batch as it is ready",
            ]}
          />
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <Button variant="outline" onClick={() => router.push(`/pm/cycles/${id}`)}>
            <ArrowLeft className="h-4 w-4" /> Back to cycle
          </Button>
          <Button onClick={onContinue} disabled={!choice || saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {choice === "batches" ? "Continue to Batch 1" : "Continue"}
            {!saving && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** One of the two choices, as a selectable card. */
function ModeCard({
  selected,
  onSelect,
  icon,
  title,
  subtitle,
  points,
}: {
  selected: boolean
  onSelect: () => void
  icon: React.ReactNode
  title: string
  subtitle: string
  points: string[]
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex flex-col items-start rounded-2xl border-2 p-5 text-left transition-colors",
        selected
          ? "border-indigo-600 bg-indigo-50/40"
          : "border-border bg-card hover:border-indigo-300",
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
        {icon}
      </span>
      <h3 className="mt-3 text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </button>
  )
}
