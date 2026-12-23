// Data for Spark's Departments pages (/pm/cycles/[id]/departments).

import { useEffect, useRef, useState } from "react"
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { departmentApi } from "@/lib/api/department"
import { pmApi } from "@/lib/api/pm"
import { useAiStep } from "@/hooks/useAiStep"
import { HOD_WRITE_KEY } from "@/hooks/useHod"
import { loadFreshSession, useGenerateDraft, useGenerateOutline } from "@/hooks/useSessions"
import { QUERY_KEYS } from "@/lib/constants"
import { isNotApplicable, visibleAnswer } from "@/lib/departmentWorkspace"
import { isLanguageAcceptable } from "@/lib/lang"
import { canEditSession, draftContent, isOutlineStale } from "@/lib/session"
import type { Session } from "@/types"
import { toast } from "sonner"

type SessionCache = { success: boolean; session: Session }

/** Every department of the cycle with its question and answer counts. */
export function useCycleSessions(cycleId: string, enabled: boolean) {
  return useQuery({
    // Under ["pm"], so every save that refreshes the PM's screens refreshes it.
    queryKey: ["pm", "cycle", cycleId, "sessions"],
    queryFn: () => pmApi.cycleSessions(cycleId),
    enabled: enabled && !!cycleId,
    staleTime: 0,
    refetchInterval: 30_000,
  })
}

/** The session's supporting documents and the file each answer came from. */
export function useSessionDocuments(sessionId: string) {
  return useQuery({
    queryKey: ["session", sessionId, "documents"],
    queryFn: () => departmentApi.getSessionDocuments(sessionId),
    enabled: !!sessionId,
    retry: false,
  })
}

/** Reload everything the department page shows. */
export function useRefreshDepartment(sessionId: string): () => Promise<void> {
  const qc = useQueryClient()
  return async () => {
    void qc.invalidateQueries({ queryKey: ["pm"] })
    void qc.invalidateQueries({ queryKey: ["hod", "sessions"] })
    await Promise.all([
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId) }),
      qc.invalidateQueries({ queryKey: ["session", sessionId], exact: true }),
    ])
  }
}

/** Moves the open page on when the client has replied. The server opens the
 *  department for answering by itself, so load the department again each time
 *  the client step is checked and is no longer waiting. */
export function useFollowClientReply(sessionId: string, hasReplied: boolean, checkedAt: number): void {
  const qc = useQueryClient()
  useEffect(() => {
    if (!hasReplied) return
    // exact: the client step's own key sits under this one and must not reload,
    // or this would run again for ever.
    void qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId), exact: true })
  }, [qc, sessionId, hasReplied, checkedAt])
}

/** When every queued question edit has settled, reload once. The same rule as
 *  the department lead's page: it swaps the temporary ids for the real ones. */
export function useReloadAfterQuestionEdits(sessionId: string): void {
  const qc = useQueryClient()
  const writing = useIsMutating({ mutationKey: HOD_WRITE_KEY(sessionId) })
  const previous = useRef(0)
  useEffect(() => {
    if (previous.current > 0 && writing === 0) {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId) })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_CLIENT_SHARE(sessionId) })
      qc.invalidateQueries({ queryKey: ["hod", "sessions"] })
      qc.invalidateQueries({ queryKey: ["pm"] })
    }
    previous.current = writing
  }, [writing, sessionId, qc])
}

const INSIGHT_SAVE_KEY = (sessionId: string) => ["session", sessionId, "save-insight"]

/** Save the PM's own insight text. */
export function useSaveManualInsight(sessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => departmentApi.saveManualInsight(sessionId, text),
    mutationKey: INSIGHT_SAVE_KEY(sessionId),
    // One at a time, so an older save can't land after a newer one.
    scope: { id: `manual-insight-${sessionId}` },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId) })
      qc.invalidateQueries({ queryKey: ["session", sessionId, "additional-insights"] })
    },
  })
}

function useSaveAnswer(sessionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (answer: { question_id: string; question: string; answer: string }) =>
      departmentApi.submitAnswers(sessionId, { answers: [answer] }),
    // The server reads, merges and writes the whole answer list, so two saves
    // at once would lose one of them.
    scope: { id: `answers-${sessionId}` },
    onSuccess: (_data, saved) => {
      qc.setQueryData<SessionCache>(["session", sessionId], (old) => {
        if (!old) return old
        const others = old.session.answers.filter((a) => a.question_id !== saved.question_id)
        return { ...old, session: { ...old.session, answers: [...others, saved] } }
      })
      qc.invalidateQueries({ queryKey: ["session", sessionId], exact: true })
      qc.invalidateQueries({ queryKey: QUERY_KEYS.HOD_SESSION(sessionId) })
      qc.invalidateQueries({ queryKey: ["dept", "dashboard"] })
      qc.invalidateQueries({ queryKey: ["pm"] })
    },
  })
}

export interface AnswerEdits {
  /** The answer as the box shows it: what was typed, else what is saved. */
  answerOf: (questionId: string) => string
  change: (questionId: string, text: string) => void
  /** Save one answer. `text` saves that instead of what was typed.
   *  False when it could not be saved. */
  commit: (questionId: string, text?: string) => Promise<boolean>
  /** Save everything typed so far. False when something could not be saved. */
  commitAll: () => Promise<boolean>
  isDirty: (questionId: string) => boolean
  isSaving: boolean
}

/**
 * What the PM has typed but not saved yet, on top of the saved answers.
 *
 * Held by the page, not by the Answers step, so changing step or reloading
 * the session in the background never loses typed text.
 */
export function useAnswerEdits(sessionId: string, session: Session | undefined): AnswerEdits {
  const [edits, setEdits] = useState<Record<string, string>>({})
  const saveAnswer = useSaveAnswer(sessionId)
  const language = session?.content_language ?? "english"

  const savedAnswer = (questionId: string): string => {
    const saved = session?.answers?.find((a) => a.question_id === questionId)
    return visibleAnswer(saved?.answer)
  }

  /** Forget an edit, unless it was changed again since `text` was sent. */
  const forget = (questionId: string, text: string) => {
    setEdits((current) => {
      if (current[questionId] !== text) return current
      const next = { ...current }
      delete next[questionId]
      return next
    })
  }

  const commit = async (questionId: string, text?: string): Promise<boolean> => {
    const value = text ?? edits[questionId]
    if (value === undefined) return true
    if (value === savedAnswer(questionId)) {
      forget(questionId, value)
      return true
    }
    const question = session?.questions.find((q) => q.question_id === questionId)
    if (!question) return false
    // "Not applicable" is a fixed English text in every report language.
    if (!isNotApplicable(value) && !isLanguageAcceptable(value, language)) return false
    setEdits((current) => ({ ...current, [questionId]: value }))
    try {
      await saveAnswer.mutateAsync({
        question_id: questionId,
        question: question.question,
        answer: value,
      })
      forget(questionId, value)
      return true
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Couldn't save the answer. Try again.")
      return false
    }
  }

  const commitAll = async (): Promise<boolean> => {
    let allSaved = true
    for (const questionId of Object.keys(edits)) {
      const saved = await commit(questionId)
      if (!saved) allSaved = false
    }
    if (!allSaved) toast.error("Some answers couldn't be saved. Check them and try again.")
    return allSaved
  }

  // Ask before the tab closes on typed text that isn't saved.
  const hasEdits = Object.keys(edits).length > 0
  useEffect(() => {
    if (!hasEdits) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [hasEdits])

  return {
    answerOf: (questionId) => edits[questionId] ?? savedAnswer(questionId),
    change: (questionId, text) => setEdits((current) => ({ ...current, [questionId]: text })),
    commit,
    commitAll,
    isDirty: (questionId) => edits[questionId] !== undefined,
    isSaving: saveAnswer.isPending,
  }
}

export interface DraftWriter {
  /** Save the answers, build the headings if needed, then write the draft. */
  write: () => Promise<void>
  isWriting: boolean
  canWrite: boolean
  draftExists: boolean
  /** Why the AI can't run now (not enough credits), or null. */
  creditsReason: string | null
}

/**
 * Writes the department's draft. Held by the page, so the bottom bar's button
 * and the Draft step share one run.
 */
export function useDraftWriter(
  session: Session,
  hasAnswers: boolean,
  saveAnswers: () => Promise<boolean>,
): DraftWriter {
  const id = session.session_id
  const qc = useQueryClient()
  const buildOutline = useGenerateOutline()
  const writeDraft = useGenerateDraft()
  const refresh = useRefreshDepartment(id)
  const outlineCredits = useAiStep("annual.outline")
  const draftCredits = useAiStep("annual.department_draft")
  const [isWriting, setIsWriting] = useState(false)
  const creditsReason = outlineCredits.reason ?? draftCredits.reason

  /** Build the headings when there are none, or the answers changed since. */
  const buildOutlineIfNeeded = async (): Promise<boolean> => {
    // Read again: saving the answers a moment ago can make the headings old.
    await loadFreshSession(qc, id)
    const latest = qc.getQueryData<SessionCache>(["session", id])?.session ?? session
    if (latest.outline_generated_at && !isOutlineStale(latest)) return true
    try {
      await buildOutline.mutateAsync(id)
      return true
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Couldn't build the headings. Try again.")
      return false
    }
  }

  const write = async () => {
    if (isWriting) return
    setIsWriting(true)
    try {
      const saved = await saveAnswers()
      if (!saved) return
      // Insight text typed just before the click must be in the draft too.
      while (qc.isMutating({ mutationKey: INSIGHT_SAVE_KEY(id) }) > 0) {
        await new Promise((done) => setTimeout(done, 60))
      }
      const hasOutline = await buildOutlineIfNeeded()
      if (hasOutline) await writeDraft.mutateAsync(id)
    } catch {
      // useGenerateDraft has already shown the error.
    } finally {
      await refresh()
      setIsWriting(false)
    }
  }

  return {
    write,
    isWriting,
    canWrite: canEditSession(session.status) && hasAnswers && !creditsReason,
    draftExists: !!session.draft_generated_at || !!draftContent(session).trim(),
    creditsReason,
  }
}
