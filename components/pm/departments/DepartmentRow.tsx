import Link from "next/link"
import { departmentHint, doneSteps } from "@/lib/departmentWorkspace"
import { cn } from "@/lib/utils"
import type { CycleSession } from "@/types"

const STEP_COUNT = 4

/** One department in the list: what it needs, how far it is, and the way in. */
export function DepartmentRow({ session, href }: { session: CycleSession; href: string }) {
  const hint = departmentHint(session)
  const done = doneSteps(session)
  const steps = Array.from({ length: STEP_COUNT }, (_, index) => index < done)

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4040c8]/10 text-xs font-extrabold text-[#4040c8]">
        {(session.department_code || session.department_name).slice(0, 3).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-bold text-[#1A1D2E]">{session.department_name}</p>
        {hint ? (
          <span className="mt-1 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            {hint}
          </span>
        ) : (
          <span className="mt-1 inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            Approved
          </span>
        )}
      </div>
      <div className="w-56 max-w-full">
        <div className="flex gap-1" role="img" aria-label={`${done} of ${STEP_COUNT} steps done`}>
          {steps.map((isDone, index) => (
            <span
              key={index}
              className={cn("h-1.5 flex-1 rounded-full", isDone ? "bg-[#4040c8]" : "bg-slate-200")}
            />
          ))}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {session.question_count === 0
            ? "No questions yet"
            : `${session.answered_count} of ${session.question_count} questions answered`}
        </p>
      </div>
      <Link
        href={href}
        className="inline-flex w-24 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
      >
        {session.status === "submitted" ? "Review" : "Open"}
      </Link>
    </li>
  )
}
