import type { ReactNode } from "react"
import { Info } from "lucide-react"

/**
 * The highlighted "How to fill Batch N" steps above the section grid on the
 * batch screens (user request 2026-12-10: the PM must see how to pick).
 */
export function BatchHowTo({ title, steps }: { title: string; steps: ReactNode[] }) {
  return (
    <div className="flex gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
      <div>
        <p className="text-sm font-semibold text-indigo-900">{title}</p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-sm text-indigo-900/80">
          {steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
