"use client"

import { useState } from "react"
import { Info, Pencil, Plus, Trash2 } from "lucide-react"
import { ClaimLine } from "@/components/report/ClaimLine"
import { FactDialog } from "@/components/report/FactDialog"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useChangeFact } from "@/hooks/useReportBuilder"
import type { DepartmentClaim, DepartmentClaimInput, DepartmentClaimsGroup } from "@/lib/api/pm"

const ORIGIN_LABEL = { edited: "Edited", added: "Added by you" }

/** One department's facts with Edit, Remove and Add. Spark only. */
export function EditableFacts({ cycleId, dept }: { cycleId: string; dept: DepartmentClaimsGroup }) {
  const change = useChangeFact(cycleId, dept.session_id)
  const [editing, setEditing] = useState<DepartmentClaim | "new" | null>(null)
  const [removing, setRemoving] = useState<DepartmentClaim | null>(null)
  // Removing leaves no trace in the list, so remember it while the page is open.
  const [hasRemoved, setHasRemoved] = useState(false)
  const hasChanges = hasRemoved || dept.claims.some((claim) => originLabel(claim) !== null)

  const save = (input: DepartmentClaimInput) => {
    const claimId = editing && editing !== "new" ? editing.id : undefined
    change.mutate({ action: "save", claimId, input }, { onSuccess: () => setEditing(null) })
  }
  const remove = () => {
    if (!removing) return
    change.mutate(
      { action: "remove", claimId: removing.id },
      {
        onSuccess: () => {
          setRemoving(null)
          setHasRemoved(true)
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {hasChanges ? (
          <p className="flex min-w-0 flex-1 items-start gap-2 text-xs text-slate-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
            Changes are used from now on. Report sections already written don&apos;t update by
            themselves. If you have analyzed the drafts, analyze them again.
          </p>
        ) : (
          <span />
        )}
        <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add fact
        </Button>
      </div>

      {dept.claims.map((claim) => (
        <div key={claim.id} className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <ClaimLine claim={claim} />
            {originLabel(claim) && (
              <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                {originLabel(claim)}
              </span>
            )}
          </div>
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(claim)}>
              <Pencil className="mr-1 h-3 w-3" /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => setRemoving(claim)}
            >
              <Trash2 className="mr-1 h-3 w-3" /> Remove
            </Button>
          </div>
        </div>
      ))}

      {editing && (
        <FactDialog
          fact={editing === "new" ? undefined : editing}
          sources={dept.sources ?? []}
          isSaving={change.isPending}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this fact?"
        description={removing?.text ?? ""}
        confirmLabel="Remove"
        onConfirm={remove}
        isLoading={change.isPending}
      />
    </div>
  )
}

/** "Edited" / "Added by you", or null for a fact as the AI read it. */
function originLabel(claim: DepartmentClaim): string | null {
  if (claim.origin === "edited" || claim.origin === "added") return ORIGIN_LABEL[claim.origin]
  return null
}
