"use client"

import { useState } from "react"
import { ClientDocumentsList } from "@/components/share/ClientDocumentsList"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { ClientSupportingDocument } from "@/lib/api/share"
import { cn } from "@/lib/utils"

type Tab = "client" | "ours"

interface ViewDocumentsDialogProps {
  open: boolean
  onClose: () => void
  departmentName: string
  /** The files the client attached on their link. */
  clientDocuments: ClientSupportingDocument[]
  /** Every file stored for this department, the client's included. */
  allDocuments: { id: string; filename: string }[]
}

/** Keep only the files the client did not send: the ones uploaded on our side. */
function ourDocuments(
  allDocuments: { id: string; filename: string }[],
  clientDocuments: ClientSupportingDocument[],
): { id: string; filename: string }[] {
  const clientIds = new Set(clientDocuments.map((document) => document.id))
  const ours: { id: string; filename: string }[] = []
  for (const document of allDocuments) {
    if (!clientIds.has(document.id)) ours.push(document)
  }
  return ours
}

/** "Uploaded Documents": the client's files and ours, on two tabs, each file
 *  with a Download button. */
export function ViewDocumentsDialog({
  open, onClose, departmentName, clientDocuments, allDocuments,
}: ViewDocumentsDialogProps) {
  const ours = ourDocuments(allDocuments, clientDocuments)
  // Open on the client's files when there are any, else on ours.
  const [tab, setTab] = useState<Tab>(clientDocuments.length > 0 ? "client" : "ours")
  const shown = tab === "client" ? clientDocuments : ours

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <DialogContent className="flex max-h-[85vh] max-w-lg flex-col rounded-2xl border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-slate-900">Uploaded Documents</DialogTitle>
          <DialogDescription className="text-slate-500">
            Every file for {departmentName}: the client&apos;s and ours.
          </DialogDescription>
        </DialogHeader>

        <div role="tablist" aria-label="Who sent the files" className="flex gap-1 rounded-xl bg-slate-100 p-1">
          <TabButton selected={tab === "client"} onClick={() => setTab("client")}>
            From the client ({clientDocuments.length})
          </TabButton>
          <TabButton selected={tab === "ours"} onClick={() => setTab("ours")}>
            Uploaded by us ({ours.length})
          </TabButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
              No documents yet.
            </p>
          ) : (
            <ClientDocumentsList documents={shown} />
          )}
        </div>

        <DialogFooter>
          <WorkspaceButton onClick={onClose}>Close</WorkspaceButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** One tab: white with purple text when it is the open one. */
function TabButton({
  selected, onClick, children,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex-1 rounded-lg px-3 py-2 text-sm font-bold transition-colors",
        selected ? "bg-white text-[#4040c8] shadow-sm" : "text-slate-500 hover:text-slate-700",
      )}
    >
      {children}
    </button>
  )
}
