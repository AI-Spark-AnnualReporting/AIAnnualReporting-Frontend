/**
 * The canvas before there is a website: a quiet sketch of one (header,
 * cover, three blocks) with one line saying what happens next.
 *
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import { cn } from "@/lib/utils"

import styles from "./studio.module.css"

/**
 * @param firstVisit nothing is saved yet (the four questions are on the right)
 */
export function StudioEmptyState({ firstVisit }: { firstVisit: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-white">
      <div aria-hidden className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center gap-3 px-8">
          <span className={cn(styles.shimmer, "h-7 w-24 rounded-lg")} />
          <span className="flex-1" />
          <span className={cn(styles.shimmer, "h-8 w-20 rounded-full")} />
        </div>
        <div className="relative mx-6 flex h-[46%] min-h-[220px] shrink-0 flex-col justify-end gap-3 overflow-hidden rounded-[20px] bg-slate-100 p-10">
          <span className={cn(styles.shimmer, "h-3 w-40 rounded-full")} />
          <span className={cn(styles.shimmer, "h-9 w-[55%] max-w-xl rounded-xl")} />
          <span className={cn(styles.shimmer, "h-9 w-[38%] max-w-md rounded-xl")} />
        </div>
        <div className="grid grid-cols-3 gap-4 px-6 pt-6">
          {[0, 1, 2].map((index) => (
            <span key={index} className={cn(styles.shimmer, "h-28 rounded-2xl")} />
          ))}
        </div>
      </div>
      <div className="absolute inset-0 grid place-items-center p-6">
        <div className={cn(styles.material, styles.materialize, "max-w-sm rounded-[22px] px-7 py-6 text-center")}>
          <p className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">Your website appears here</p>
          <p className="mt-1.5 text-[13px] leading-relaxed tracking-[0.005em] text-slate-500">
            {firstVisit
              ? "Answer four quick questions on the right, or skip them, then choose how to start."
              : "Opening your saved website…"}
          </p>
        </div>
      </div>
    </div>
  )
}
