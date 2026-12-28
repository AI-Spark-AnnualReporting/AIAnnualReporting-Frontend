"use client"

import { useCallback, useState } from "react"
import { SharedPageWindow } from "./SharedPageWindow"
import { BTN_SECONDARY } from "./shared"
import type { QuestionCommenting } from "./QuestionComments"

/** The page a share thread is about. "View" shows it in a window, to read only. */
export function SharedPageCard({
  threadId,
  title,
  companyId,
  companyName,
  commenting,
}: {
  threadId: string
  title: string
  companyId: string
  companyName: string | null
  commenting: QuestionCommenting
}) {
  const [viewing, setViewing] = useState(false)
  const closeWindow = useCallback(() => setViewing(false), [])

  return (
    <div
      style={{
        marginTop: 14,
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "11px 13px",
        borderRadius: 12,
        background: "#F6F7FC",
        border: "1px solid #E2E4F0",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#1A1D2E" }}>{title}</div>
        <div style={{ fontSize: 12, color: "#5A6080" }}>Latest version</div>
      </div>
      <button type="button" style={BTN_SECONDARY} onClick={() => setViewing(true)}>
        View
      </button>

      {viewing && (
        <SharedPageWindow
          threadId={threadId}
          companyId={companyId}
          companyName={companyName}
          title={title}
          commenting={commenting}
          onClose={closeWindow}
        />
      )}
    </div>
  )
}
