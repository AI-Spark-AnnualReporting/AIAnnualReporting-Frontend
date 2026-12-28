"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileText, Loader2, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAuth } from "@/contexts/AuthContext"
import { getActingCompany } from "@/lib/actingCompany"
import { communicationsApi, type CommunicationMember } from "@/lib/api/communications"
import { detailMessage } from "@/components/communication/review/shared"

/**
 * "Share with Internal Members": pick people, add a message if wanted, and
 * start a private thread that links to this page. Every share is a new thread.
 */
export function ShareInternalDialog({
  title,
  linkPath,
  onClose,
  onStarted,
}: {
  title: string
  linkPath: string
  onClose: () => void
  onStarted: (threadId: string) => void
}) {
  const { user } = useAuth()
  const people = useQuery({
    queryKey: ["share-members", getActingCompany()],
    queryFn: () => communicationsApi.shareMembers(),
  })
  const [search, setSearch] = useState("")
  const [pickedIds, setPickedIds] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const others = (people.data?.members ?? []).filter((person) => person.user_id !== user?.user_id)
  const matches = others.filter((person) =>
    person.full_name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const sparkMatches = matches.filter((person) => person.group === "spark")
  const companyMatches = matches.filter((person) => person.group === "company")
  const companyName = people.data?.company_name ?? "Company"
  const picked = others.filter((person) => pickedIds.includes(person.id))

  const toggle = (id: string) => {
    if (pickedIds.includes(id)) {
      setPickedIds(pickedIds.filter((pickedId) => pickedId !== id))
    } else {
      setPickedIds([...pickedIds, id])
    }
  }

  const start = async () => {
    if (picked.length === 0 || starting) return
    setStarting(true)
    setError(null)
    try {
      const result = await communicationsApi.startThread({
        subject: title,
        link_path: linkPath,
        message: message.trim(),
        mentioned_user_ids: picked.map((person) => person.id),
      })
      onStarted(result.thread.id)
    } catch (e) {
      setError(detailMessage(e, "Couldn't start the thread. Please try again."))
      setStarting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !starting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share with Internal Members</DialogTitle>
          <DialogDescription>Start a private thread. Everyone you pick gets an email.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 rounded-xl border bg-slate-50 px-3 py-2.5">
          <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">{companyName} · opens the latest version</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="share-people-search" className="text-sm font-medium">Who should see it?</label>
          <Input
            id="share-people-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name"
          />
          <div className="max-h-52 overflow-y-auto rounded-lg border">
            {people.isLoading && <p className="p-4 text-sm text-muted-foreground">Loading people…</p>}
            {people.isError && (
              <div className="flex items-center justify-between gap-2 p-4 text-sm text-red-700">
                Couldn&apos;t load people.
                <Button type="button" variant="outline" size="sm" onClick={() => people.refetch()}>
                  Try again
                </Button>
              </div>
            )}
            {people.isSuccess && matches.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">No one found.</p>
            )}
            <PeopleGroup label="Spark team" people={sparkMatches} pickedIds={pickedIds} onToggle={toggle} />
            <PeopleGroup label={companyName} people={companyMatches} pickedIds={pickedIds} onToggle={toggle} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="share-message" className="text-sm font-medium">Message (optional)</label>
          <Textarea
            id="share-message"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What should they look at?"
          />
        </div>

        <AudienceNote picked={picked} companyName={companyName} />
        {error && <p className="text-sm font-medium text-red-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={starting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={picked.length === 0 || starting}
            onClick={start}
            className="bg-indigo-600 text-white hover:bg-indigo-700"
          >
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Start thread
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** One group of people with checkboxes. Renders nothing when it is empty. */
function PeopleGroup({
  label,
  people,
  pickedIds,
  onToggle,
}: {
  label: string
  people: CommunicationMember[]
  pickedIds: string[]
  onToggle: (id: string) => void
}) {
  if (people.length === 0) return null
  return (
    <div role="group" aria-label={label}>
      <p className="sticky top-0 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">{label}</p>
      {people.map((person) => (
        <label
          key={person.id}
          className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50"
        >
          <input
            type="checkbox"
            className="h-4 w-4 accent-indigo-600"
            checked={pickedIds.includes(person.id)}
            onChange={() => onToggle(person.id)}
          />
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">
            {person.initials}
          </span>
          <span className="min-w-0 flex-1 truncate">{person.full_name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{person.display_role}</span>
        </label>
      ))}
    </div>
  )
}

/** Says who will read the thread, and warns when someone is from the company. */
function AudienceNote({ picked, companyName }: { picked: CommunicationMember[]; companyName: string }) {
  if (picked.length === 0) {
    return <p className="text-xs text-muted-foreground">Choose at least one person.</p>
  }
  const companyNames = picked.filter((person) => person.group === "company").map((person) => person.full_name)
  if (companyNames.length > 0) {
    return (
      <p className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800">
        <strong>{companyNames.join(", ")}</strong> from {companyName} will be able to read everything in this thread.
      </p>
    )
  }
  const names = picked.map((person) => person.full_name).join(", ")
  return <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">Only you and {names} will see this thread.</p>
}
