import { AlertCircle, Check, Loader2 } from "lucide-react"
import type { ChoicesAutoSave } from "@/hooks/useBatchChoicesAutoSave"

/** Failed saves in a row before the "Try again" link shows. */
const TRY_AGAIN_AFTER = 3

/** "Saving your choices…", "Saved", or "Couldn't save your choices. Retrying…" on a batch screen. */
export function BatchSaveStatus({ save }: { save: ChoicesAutoSave }) {
  if (save.status === "saved") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
        <Check className="h-3.5 w-3.5" />
        Saved
      </span>
    )
  }
  if (save.status === "saving") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Saving your choices…
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-amber-700">
      <AlertCircle className="h-3.5 w-3.5" />
      Couldn&apos;t save your choices. Retrying…
      {save.failures >= TRY_AGAIN_AFTER && (
        <button type="button" onClick={save.retryNow} className="ml-1 font-medium underline">
          Try again
        </button>
      )}
    </span>
  )
}
