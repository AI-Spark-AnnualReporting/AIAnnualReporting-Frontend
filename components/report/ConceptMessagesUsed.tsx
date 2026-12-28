"use client"

import { useState } from "react"
import type { ConceptMessage } from "@/lib/api/pm"
import type { AreaOfFocus } from "@/lib/areasOfFocus"

/*
 * "Concept messages used" on the consent step of the Batch 1 and Batch N
 * screens, so the PM can read which messages a batch is written from
 * (user decision 2026-12-10). Before the client chooses: every message, same
 * weight. After: only the ones used, lead first; "Not used" ones are hidden.
 */

// Longer messages open on "View full message".
const MESSAGE_PREVIEW_CHARS = 300

/** The messages under each area, by area_index; messages with no area go last. */
function groupMessagesByArea(
  areas: AreaOfFocus[],
  messages: ConceptMessage[],
): { name: string; messages: ConceptMessage[] }[] {
  const groups = areas.map((area) => ({ name: area.slogan, messages: [] as ConceptMessage[] }))
  const other: ConceptMessage[] = []
  for (const message of messages) {
    const index = message.area_index
    if (typeof index === "number" && groups[index]) groups[index].messages.push(message)
    else other.push(message)
  }
  if (other.length > 0) groups.push({ name: "Other concept messages", messages: other })
  return groups
}

/** The messages the client chose to use, the lead (primary) one first. */
function usedByClient(messages: ConceptMessage[]): ConceptMessage[] {
  const lead = messages.filter((m) => m.role === "primary")
  const rest = messages.filter((m) => m.role !== "primary" && m.role !== "none")
  return [...lead, ...rest]
}

/** "Lead" / "Supporting" once the client chose; nothing before. */
function roleLabel(message: ConceptMessage, clientChose: boolean): string | null {
  if (!clientChose || !message.role) return null
  return message.role === "primary" ? "Lead" : "Supporting"
}

export function ConceptMessagesUsed({
  areas,
  messages,
  clientChose,
  awaitingApproval = false,
  isRtl,
}: {
  areas: AreaOfFocus[]
  messages: ConceptMessage[]
  /** True once the client approved their Primary / Secondary / Not used choices. */
  clientChose: boolean
  /** The client sent their choices, but Spark has not approved them yet. */
  awaitingApproval?: boolean
  isRtl: boolean
}) {
  const groups = groupMessagesByArea(areas, messages)
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Concept messages used</h2>
        {/* The client's choices are approved and used (user request 2026-12-10). */}
        {clientChose && (
          <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">
            Client approved
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {clientChose
          ? "The messages the client chose, the lead one first. Messages they marked “Not used” are left out."
          : awaitingApproval
            ? "The client has sent their choices. Until Spark approves them, every concept message is used with the same weight."
            : "The client hasn't chosen yet, so every concept message is used with the same weight."}
      </p>
      <div className="mt-4 space-y-5">
        {groups.map((group) => {
          const shown = clientChose ? usedByClient(group.messages) : group.messages
          return (
            <div key={group.name}>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500" dir={isRtl ? "rtl" : undefined}>
                {group.name}
              </p>
              <div className="mt-2 space-y-2">
                {shown.map((message, i) => (
                  <MessagePreview
                    key={`${group.name}-${i}`}
                    message={message}
                    label={roleLabel(message, clientChose)}
                    isRtl={isRtl}
                  />
                ))}
                {shown.length === 0 && (
                  <p className="text-xs text-muted-foreground">No concept messages used for this area.</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** One message: title, an optional Lead / Supporting tag, and its text (folded when long). */
function MessagePreview({
  message,
  label,
  isRtl,
}: {
  message: ConceptMessage
  label: string | null
  isRtl: boolean
}) {
  const [open, setOpen] = useState(false)
  const text = (message.description ?? "").trim()
  const long = text.length > MESSAGE_PREVIEW_CHARS
  return (
    <div className="rounded-xl bg-slate-50 p-3" dir={isRtl ? "rtl" : undefined}>
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium text-slate-900">{message.title}</p>
        {label && (
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
            {label}
          </span>
        )}
      </div>
      <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
        {open || !long ? text : `${text.slice(0, MESSAGE_PREVIEW_CHARS)}…`}
      </p>
      {long && (
        <button
          type="button"
          className="mt-1.5 text-xs font-medium text-indigo-600 hover:underline"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Show less" : "View full message"}
        </button>
      )}
    </div>
  )
}
