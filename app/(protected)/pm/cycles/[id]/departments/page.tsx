"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Loader2 } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useCycleSessions } from "@/hooks/useDepartmentWorkspace"
import { usePMCycleDashboard, useSetQuestionsDeadline } from "@/hooks/useSessions"
import { DepartmentRow } from "@/components/pm/departments/DepartmentRow"
import { SparkOnly } from "@/components/pm/departments/SparkOnly"
import { WorkspaceBar, WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { EmptyState } from "@/components/ui/empty-state"
import { PageLoader } from "@/components/ui/spinner"
import {
  departmentFilter,
  departmentHint,
  nextDepartment,
  waitsForReview,
  type DepartmentFilter,
} from "@/lib/departmentWorkspace"
import { cn } from "@/lib/utils"
import type { CycleSession } from "@/types"

const FILTERS: { value: DepartmentFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "submitted", label: "Submitted" },
  { value: "needs_changes", label: "Needs changes" },
  { value: "approved", label: "Approved" },
]

/** The departments under one filter pill. */
function filterSessions(sessions: CycleSession[], filter: DepartmentFilter): CycleSession[] {
  if (filter === "all") return sessions
  return sessions.filter((session) => departmentFilter(session.status) === filter)
}

export default function DepartmentsPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <SparkOnly cycleId={id}>
      <Departments cycleId={id} />
    </SparkOnly>
  )
}

function Departments({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const { user } = useAuth()
  const { data, isLoading, isError, refetch } = useCycleSessions(cycleId, true)
  const [filter, setFilter] = useState<DepartmentFilter>("all")

  if (isLoading) return <PageLoader />
  if (isError || !data) {
    return (
      <EmptyState
        title="Couldn't load the departments"
        description="Something went wrong. Please try again."
        action={<WorkspaceButton onClick={() => refetch()}>Try again</WorkspaceButton>}
      />
    )
  }

  const sessions = [...data.sessions].sort((a, b) =>
    a.department_name.localeCompare(b.department_name),
  )
  const visible = filterSessions(sessions, filter)
  const doneByYou = sessions.filter((session) => session.user_id === user?.user_id).length
  const next = nextDepartment(sessions)
  const hrefFor = (session: CycleSession) =>
    `/pm/cycles/${cycleId}/departments/${session.session_id}`

  return (
    <div className="pb-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href={`/pm/cycles/${cycleId}`}
            aria-label="Back to the cycle"
            className="mt-0.5 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-extrabold text-[#1A1D2E]">Departments</h1>
            <p className="mt-1 text-sm text-slate-500">
              Check the questions, fill in the answers and approve each department here.
            </p>
          </div>
        </div>
        <AnswersDue cycleId={cycleId} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Departments" value={sessions.length} />
        <StatCard label="Done by you" value={doneByYou} />
        <StatCard
          label="Waiting for your review"
          value={sessions.filter(waitsForReview).length}
          highlight
        />
        <StatCard label="Approved" value={filterSessions(sessions, "approved").length} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter departments">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
              filter === value
                ? "border-[#4040c8] bg-[#4040c8] text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {label} {filterSessions(sessions, value).length}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {sessions.length === 0 ? "This cycle has no departments yet." : "No departments here."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {visible.map((session) => (
            <DepartmentRow key={session.session_id} session={session} href={hrefFor(session)} />
          ))}
        </ul>
      )}

      {next && (
        <WorkspaceBar message={`${next.department_name}: ${departmentHint(next)}.`}>
          <WorkspaceButton tone="primary" onClick={() => router.push(hrefFor(next))}>
            Open {next.department_name}
          </WorkspaceButton>
        </WorkspaceBar>
      )}
    </div>
  )
}

function StatCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  const amber = highlight && value > 0
  return (
    <div className={cn("rounded-2xl border p-4", amber ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white")}>
      <p className={cn("text-xs font-semibold", amber ? "text-amber-700" : "text-slate-500")}>{label}</p>
      <p className={cn("mt-1 text-2xl font-extrabold", amber ? "text-amber-700" : "text-[#1A1D2E]")}>{value}</p>
    </div>
  )
}

/** The date answers are due. Saved with a button, not on every change: each
 *  save notifies the departments. */
function AnswersDue({ cycleId }: { cycleId: string }) {
  const { data } = usePMCycleDashboard(cycleId)
  const setDeadline = useSetQuestionsDeadline(cycleId)
  const [picked, setPicked] = useState<string | null>(null)

  const cycle = (data as { cycle?: { questions_deadline?: string | null } } | undefined)?.cycle
  const saved = cycle?.questions_deadline?.slice(0, 10) ?? ""
  const value = picked ?? saved
  const changed = value !== "" && value !== saved

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="answers-due" className="text-xs font-semibold text-slate-500">
        Answers due
      </label>
      <input
        id="answers-due"
        type="date"
        value={value}
        onChange={(event) => setPicked(event.target.value)}
        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#1A1D2E] outline-none focus:border-[#4040c8] focus:ring-2 focus:ring-[#4040c8]/20"
      />
      {changed && (
        <WorkspaceButton
          tone="primary"
          disabled={setDeadline.isPending}
          onClick={() => setDeadline.mutate(value)}
        >
          {setDeadline.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save
        </WorkspaceButton>
      )}
    </div>
  )
}
