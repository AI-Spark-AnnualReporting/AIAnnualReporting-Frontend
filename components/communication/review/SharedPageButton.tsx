"use client"

import { useCallback, useState } from "react"
import { SharedPageWindow } from "./SharedPageWindow"
import { BTN_SECONDARY } from "./shared"
import type { QuestionCommenting } from "./QuestionComments"

/** Opens the page a share thread is about in a window, to read only. Sits in
 *  the thread's bottom bar, so it is in reach without scrolling. */
export function SharedPageButton({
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
    <>
      <button type="button" style={BTN_SECONDARY} onClick={() => setViewing(true)}>
        {/* A long page name is cut short, so the bar stays on one line. */}
        <span dir="auto" style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {`View ${title}`}
        </span>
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
    </>
  )
}
