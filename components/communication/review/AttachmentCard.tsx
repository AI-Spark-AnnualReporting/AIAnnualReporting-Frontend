"use client"

import { useState } from "react"
import { Download, FileText } from "lucide-react"
import type { ThreadAttachment } from "@/lib/api/communications"
import { formatFileSize } from "@/lib/utils"
import { BTN_SECONDARY } from "./shared"

/** A file someone sent in a thread: its name, size and a Download button. */
export function AttachmentCard({
  attachment,
  onDownload,
}: {
  attachment: ThreadAttachment
  onDownload: (attachment: ThreadAttachment) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    await onDownload(attachment)
    setBusy(false)
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 13px",
        borderRadius: 10,
        background: "#F6F7FC",
        border: "1px solid #E2E4F0",
        maxWidth: 380,
      }}
    >
      <FileText size={18} color="#4040C8" style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          dir="auto"
          title={attachment.filename}
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            color: "#1A1D2E",
            textAlign: "left",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {attachment.filename}
        </div>
        <div style={{ fontSize: 11, color: "#5A6080" }}>
          {attachment.download_url ? formatFileSize(attachment.file_size_bytes ?? 0) : "File no longer available"}
        </div>
      </div>
      {attachment.download_url && (
        <button
          type="button"
          style={BTN_SECONDARY}
          disabled={busy}
          onClick={download}
          aria-label={`Download ${attachment.filename}`}
        >
          <Download size={13} />
          {busy ? "Opening…" : "Download"}
        </button>
      )}
    </div>
  )
}
