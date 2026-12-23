"use client"

import { useState } from "react"
import { Send } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { useAuth } from "@/contexts/AuthContext"
import { useSendReminder } from "@/hooks/useSessions"
import type { HODSession } from "@/lib/api/hod"

/** Send the department a notification about one question. */
export function AskDepartment({
  session, departmentName, question,
}: {
  session: HODSession
  departmentName: string
  question: string
}) {
  const { user } = useAuth()
  const send = useSendReminder()
  const [message, setMessage] = useState<string | null>(null)

  // The department's lead and whoever is answering, but never yourself.
  const people = new Set<string>()
  for (const userId of [session.hod_user_id, session.user_id]) {
    if (userId && userId !== user?.user_id) people.add(userId)
  }
  const cycleName = session.reporting_cycles?.cycle_name || "annual report"

  const sendMessage = async () => {
    if (!message?.trim()) return
    try {
      await send.mutateAsync({
        user_ids: [...people],
        title: `Question about the ${cycleName}`,
        message: message.trim(),
        priority: "normal",
      })
      setMessage(null)
    } catch {
      // The hook shows the error; the window stays open with the text.
    }
  }

  return (
    <>
      <WorkspaceButton
        disabled={people.size === 0}
        title={people.size === 0 ? "This department has no one else to ask" : undefined}
        onClick={() => setMessage(`Please help ${departmentName} answer this question:\n\n${question}`)}
      >
        <Send className="h-3.5 w-3.5" /> Ask the department
      </WorkspaceButton>
      <ConfirmDialog
        open={message !== null}
        onOpenChange={(open) => !open && setMessage(null)}
        title={`Ask ${departmentName}`}
        description="They get this as a notification."
        confirmLabel="Send"
        variant="default"
        isLoading={send.isPending}
        onConfirm={sendMessage}
      >
        <textarea
          value={message ?? ""}
          onChange={(event) => setMessage(event.target.value)}
          rows={6}
          dir="auto"
          aria-label="Message"
          className="w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#4040c8]"
        />
      </ConfirmDialog>
    </>
  )
}
