"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Copy, Loader2, Sparkles, X } from "lucide-react"
import { toast } from "sonner"
import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { ProsePreview } from "@/components/ui/prose-preview"
import { useAiStep } from "@/hooks/useAiStep"
import { departmentApi } from "@/lib/api/department"
import { copyTextToClipboard } from "@/lib/copyText"
import { splitQuestion } from "@/lib/questionText"
import type { Question } from "@/types"

/** One question's "Improve with AI" request: still waiting, and the reply once it came. */
export interface ImproveRequest {
  asking: boolean
  version: string | null
}

const NO_REQUEST: ImproveRequest = { asking: false, version: null }

/** What the Answers step keeps for every question, so a reply survives closing
 *  the panel or moving to another question. */
export interface ImproveRequests {
  requestOf: (questionId: string) => ImproveRequest
  /** Sends the instruction and the answer. True when a reply came back. */
  ask: (questionId: string, instruction: string, currentAnswer: string) => Promise<boolean>
  discard: (questionId: string) => void
}

/**
 * Holds the Improve with AI requests of every question in one place.
 *
 * Why this lives in the Answers step and not in the panel: the panel (and the
 * answer card around it) is rebuilt when the panel closes or another question
 * opens. Kept here, a reply that arrives later still lands on its own question
 * and waits there until it is used or discarded. Leaving the page loses it.
 */
export function useImproveRequests(sessionId: string): ImproveRequests {
  const [requests, setRequests] = useState<Record<string, ImproveRequest>>({})

  /** Replaces one question's request, leaving the others as they are. */
  const setRequest = useCallback((questionId: string, request: ImproveRequest) => {
    setRequests((all) => ({ ...all, [questionId]: request }))
  }, [])

  const requestOf = (questionId: string): ImproveRequest => requests[questionId] ?? NO_REQUEST

  const ask = async (questionId: string, instruction: string, currentAnswer: string): Promise<boolean> => {
    setRequest(questionId, { asking: true, version: null })
    try {
      const message = currentAnswer.trim() ? `${instruction}\n\n${currentAnswer.trim()}` : instruction
      const reply = await departmentApi.aiAssist(sessionId, {
        message,
        question_id: questionId,
        include_documents: false,
      })
      const replyText = typeof reply?.response === "string" ? reply.response.trim() : ""
      setRequest(questionId, { asking: false, version: replyText || null })
      if (!replyText) toast.error("Couldn't get a response — please try again.")
      return !!replyText
    } catch {
      setRequest(questionId, NO_REQUEST)
      toast.error("Couldn't reach the AI — please try again.")
      return false
    }
  }

  const discard = (questionId: string) => setRequest(questionId, NO_REQUEST)

  return { requestOf, ask, discard }
}

interface ImproveWithAiProps {
  questionId: string
  /** "Question 4 · Financial Systems Integration", shown in the panel's header. */
  questionLabel: string
  /** The answer as the box shows it now. */
  currentAnswer: string
  requests: ImproveRequests
  /** Put the AI's version in the answer box and save it. True when saved. */
  onUse: (text: string) => Promise<boolean>
}

/** "Question 4 · Financial Systems Integration": the place and topic of a question. */
export function questionLabel(question: Question, index: number): string {
  const { topic } = splitQuestion(question.question)
  return topic ? `Question ${index + 1} · ${topic}` : `Question ${index + 1}`
}

/**
 * "Improve with AI": a button beside Previous / Next. It opens a panel that
 * floats just above it: say what to change, see the AI's version, then Use
 * this version, Copy or Discard. The same AI call as the department page's
 * "Ask AI to refine". Nothing changes in the answer until Use this version.
 */
export function ImproveWithAi(props: ImproveWithAiProps) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const request = props.requests.requestOf(props.questionId)
  const asking = request.asking
  // A dot on the button: a reply is waiting while the panel is closed.
  const replyWaiting = !open && !!request.version

  // Close on Escape or on a click outside, but not while the AI is working,
  // so the panel can't be closed by accident. The × always closes it.
  useEffect(() => {
    if (!open || asking) return
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", closeOnOutsideClick)
    document.addEventListener("keydown", closeOnEscape)
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick)
      document.removeEventListener("keydown", closeOnEscape)
    }
  }, [open, asking])

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((isOpen) => !isOpen)}
        aria-expanded={open}
        className="relative inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#4040c8] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#3535b5]"
      >
        {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
        Improve with AI
        {replyWaiting && (
          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500">
            <span className="sr-only">The AI&apos;s version is ready</span>
          </span>
        )}
      </button>
      {open && (
        // Opens upwards: the button sits at the bottom of the answer card.
        <div className="absolute bottom-full right-0 z-50 pb-2.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150">
          {/* The small arrow that points down at the button. */}
          <span aria-hidden className="absolute bottom-1 right-6 h-3 w-3 rotate-45 border-b border-r border-slate-200 bg-white" />
          <ImprovePanel {...props} request={request} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

/** The panel: header, the AI's version once there is one, the prompt box and the button. */
function ImprovePanel({
  questionId, questionLabel, currentAnswer, requests, onUse, request, onClose,
}: ImproveWithAiProps & { request: ImproveRequest; onClose: () => void }) {
  const credits = useAiStep("annual.refine")
  const [instruction, setInstruction] = useState("")
  const { asking, version } = request
  const canAsk = !!instruction.trim() && !asking && !credits.blocked

  const ask = async () => {
    if (!canAsk) return
    const gotReply = await requests.ask(questionId, instruction.trim(), currentAnswer)
    if (gotReply) setInstruction("")
  }

  const applyVersion = async () => {
    if (!version) return
    const saved = await onUse(version)
    if (!saved) return
    requests.discard(questionId)
    toast.success("Applied to your answer")
    onClose()
  }

  const copyVersion = async () => {
    if (!version) return
    const copied = await copyTextToClipboard(version)
    if (copied) toast.success("Copied")
    else toast.error("Couldn't copy. Select the text and copy it by hand.")
  }

  return (
    <div
      role="dialog"
      aria-label="Improve this answer with AI"
      className="relative flex max-h-[calc(100vh-14rem)] w-[380px] max-w-[calc(100vw-4rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.35)]"
    >
      <div className="flex items-center gap-2.5 bg-[#4040c8] px-3.5 py-3 text-white">
        <Sparkles className="h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Improve with AI</p>
          <p className="truncate text-[11px] text-white/80">{questionLabel}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 hover:bg-white/15">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 space-y-2.5 overflow-y-auto p-3.5">
        {version && (
          <div className="rounded-xl border border-[#4040c8]/20 bg-[#4040c8]/5 p-3">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#4040c8]">AI&apos;s version</p>
            <ProsePreview content={version} className="text-sm leading-relaxed text-slate-700" />
            <div className="mt-2.5 flex items-center gap-4 text-xs">
              <button type="button" onClick={() => void applyVersion()} className="font-bold text-[#4040c8] hover:underline">
                Use this version
              </button>
              <button type="button" onClick={() => void copyVersion()} className="flex items-center gap-1 text-slate-500 hover:text-slate-700">
                <Copy className="h-3 w-3" /> Copy
              </button>
              <button type="button" onClick={() => requests.discard(questionId)} className="ml-auto text-slate-500 hover:text-slate-700">
                Discard
              </button>
            </div>
          </div>
        )}
        {!version && asking && (
          <p className="text-xs leading-relaxed text-slate-600">
            The AI is working on it. You can close this panel or move to another question; the
            result will wait here.
          </p>
        )}
        {!version && !asking && (
          <p className="text-xs leading-relaxed text-slate-600">
            Tell the AI how to change your answer. You&apos;ll see its version first; your answer only
            changes if you click Use this version.
          </p>
        )}

        <label htmlFor={`improve-${questionId}`} className="block text-xs font-bold text-slate-600">
          What should change?
        </label>
        <textarea
          id={`improve-${questionId}`}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          disabled={asking || credits.blocked}
          rows={3}
          dir="auto"
          placeholder="e.g. Make it shorter, more formal, or add this year's figures"
          className="w-full resize-none rounded-xl border border-slate-200 p-2.5 text-sm leading-relaxed text-[#1A1D2E] outline-none focus:border-[#4040c8] focus:ring-2 focus:ring-[#4040c8]/20 disabled:bg-slate-50"
        />
        <button
          type="button"
          onClick={() => void ask()}
          disabled={!canAsk}
          title={credits.reason ?? undefined}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4040c8] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#3535b5] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {asking ? "Improving…" : "Improve answer"}
        </button>
        <AiCreditsReason step="annual.refine" className="mt-0" />
      </div>
    </div>
  )
}
