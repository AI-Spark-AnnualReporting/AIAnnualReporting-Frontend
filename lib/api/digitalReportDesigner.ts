/**
 * The AI designer's stream (2026-12-16): POST the PM's request and draft,
 * read Server-Sent Events while the server's LangGraph graph designs the
 * website part by part.
 *
 * fetch + a stream reader, not EventSource: EventSource can't send the
 * Authorization header or a body (same reason as lib/api/sectionBlocks.ts).
 *
 * Plan: Centriton/.claude/plans/digital-report-ai-designer.md
 */
import { getActingCompany } from "@/lib/actingCompany"
import { checkAiCreditsHeader, showAiCreditsRefusal } from "@/lib/aiCreditsToast"
import { readDesignerEvent, type DesignerEvent } from "@/lib/digitalReportDesigner"
import { parseSseFrames } from "@/lib/sseFrames"

import type { DigitalReportDraft } from "./digitalReport"
import { apiClient } from "./client"
import { fetchWithRefresh } from "./session"

/** Shown only if picking up again fails too (the studio first keeps what landed and carries on). */
export const LOST_MESSAGE = "The connection to the AI designer dropped."

/** What a designer call sends: the request, the selected piece and the draft. */
export interface DesignerRequest {
  /** "design": the whole website. "change": a follow-up about some parts. "continue": finish `continueParts`. */
  kind: "design" | "change" | "continue"
  request: string
  target: string | null
  draft: DigitalReportDraft
  continueParts?: string[]
}

/** The draft as the server reads it (the same fields as every studio call). */
function bodyOf(request: DesignerRequest): Record<string, unknown> {
  const { draft } = request
  const body: Record<string, unknown> = { request: request.request, target: request.target, layout: draft.layout }
  if (draft.sitemap) body.sitemap = draft.sitemap
  if (draft.design) body.design = draft.design
  if (draft.brief) body.brief = draft.brief
  if (draft.ai_design !== undefined) body.ai_design = draft.ai_design
  if (request.kind === "continue") body.continue_parts = request.continueParts ?? []
  return body
}

/**
 * Run the AI designer and hand every event to `onEvent` as it arrives.
 * A refusal before the stream starts (no credits, no access) arrives as one
 * "error" event. Resolves when the stream ends or is stopped; never rejects.
 */
export async function streamDesigner(
  cycleId: string,
  request: DesignerRequest,
  onEvent: (event: DesignerEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const base = (apiClient.defaults.baseURL ?? "").trim().replace(/\/+$/, "")
  const path = request.kind === "design" ? "design" : "design-change"
  let ended = false
  const url = `${base}/pm/cycles/${encodeURIComponent(cycleId)}/digital-report/${path}`
  const headers: Record<string, string> = { Accept: "text/event-stream", "Content-Type": "application/json" }
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("access_token")
    if (token) headers.Authorization = `Bearer ${token}`
    const company = getActingCompany()
    if (company) headers["X-Company-Id"] = company
  }
  try {
    const response = await fetchWithRefresh(url, {
      method: "POST", headers, signal, cache: "no-store", body: JSON.stringify(bodyOf(request)),
    })
    checkAiCreditsHeader(response.headers)
    if (!response.ok || !response.body) {
      const body = await response.json().catch(() => null)
      showAiCreditsRefusal(response.status, body?.detail ?? body?.message)
      onEvent({ event: "error", message: String(body?.detail ?? body?.message ?? "The AI designer couldn't start. Try again.") })
      return
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder("utf-8")
    let buffer = ""
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const { frames, rest } = parseSseFrames(buffer)
      buffer = rest
      for (const frame of frames) {
        let payload: unknown
        try {
          payload = JSON.parse(frame.data)
        } catch {
          continue
        }
        const event = readDesignerEvent(frame.event, payload)
        if (!event) continue
        if (event.event === "end") ended = true
        onEvent(event)
      }
    }
    // The server always ends with "end": a stream that just stops was cut off on the way.
    if (!ended) onEvent({ event: "error", message: LOST_MESSAGE, lost: true })
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError" || signal.aborted) return
    onEvent({ event: "error", message: LOST_MESSAGE, lost: true })
  }
}
