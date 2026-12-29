"use client"

import { useState } from "react"
import { Loader2, MessageSquarePlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EventTime } from "@/components/ui/event-time"
import { Textarea } from "@/components/ui/textarea"
import type { MessageQuestion, ThreadMessage } from "@/lib/api/communications"
import { detailMessage } from "./shared"

/** The thread's messages, and how to add a comment. No `onAdd`: read only. */
export interface QuestionCommenting {
  messages: ThreadMessage[]
  onAdd?: (question: MessageQuestion, text: string) => Promise<void>
}

/** The comments on one question or section of a shared page, and "Add comment". */
export function QuestionComments({
  question,
  commenting,
}: {
  question: MessageQuestion
  commenting: QuestionCommenting
}) {
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const comments = commenting.messages.filter((message) => message.question?.id === question.id)
  const { onAdd } = commenting

  const save = async () => {
    if (!onAdd || !text.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(question, text.trim())
      setText("")
      setWriting(false)
    } catch (e) {
      setError(detailMessage(e, "Couldn't save your comment. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  const cancel = () => {
    setText("")
    setError(null)
    setWriting(false)
  }

  return (
    <div className="mt-3 space-y-2">
      {comments.map((comment) => (
        <div key={comment.id} className="rounded-lg bg-amber-50 px-3 py-2">
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{comment.sender.full_name}</span>
            {" · "}
            <EventTime value={comment.created_at} />
          </p>
          <p dir="auto" className="mt-0.5 whitespace-pre-line break-words">{comment.body}</p>
        </div>
      ))}

      {onAdd && !writing && (
        <Button type="button" variant="outline" size="sm" onClick={() => setWriting(true)}>
          <MessageSquarePlus className="h-4 w-4" /> Add comment
        </Button>
      )}

      {onAdd && writing && (
        <div className="space-y-2">
          <Textarea
            autoFocus
            dir="auto"
            rows={2}
            maxLength={5000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Comment on: ${question.text}`}
            placeholder="Write a comment. Everyone in this thread can see it."
          />
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={!text.trim() || saving} onClick={save}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Comment
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
