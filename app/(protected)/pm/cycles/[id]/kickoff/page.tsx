"use client"

import { use, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { usePMCycleDashboard, useSurveyQuestions } from "@/hooks/useSessions"
import { pmApi, CycleBriefFields, SurveyQuestion } from "@/lib/api/pm"
import { storeKickoffAnswers } from "@/lib/kickoffBriefStorage"
import { PageLoader } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { KickoffStepper } from "@/components/pm/kickoff-stepper"
import { ShareWithClientButton } from "@/components/pm/ShareWithClientButton"
import { KickoffHistoryButton } from "@/components/pm/KickoffHistoryPanel"
import { useAuth } from "@/contexts/AuthContext"
import {
  QuestionnaireForm,
  QuestionnaireValue,
  QuestionDrafts,
  answerAfterOptionsChange,
  cleanChoices,
  finishDraft,
  buildAnswersPayload as buildPayload,
  emptyQuestionnaireValue,
  answeredCount as countAnswered,
  requiredCount as countRequired,
  isComplete,
  valueFromAnswers,
} from "@/components/pm/QuestionnaireForm"
import {
  useApproveShare,
  useCycleShares,
  useSendBackShare,
  useSkipClient,
} from "@/hooks/useShare"
import { canSkipClient, wentAheadWithoutClient } from "@/lib/shareSkip"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Download, FileText, Loader2,
  Plus, Save, ShieldAlert, Sparkles, Undo2, X,
} from "lucide-react"
import { documentsApi } from "@/lib/api/documents"

/* ────────────────────────────────────────────────────────────────────────────
   STRATEGIC BRIEF & THEMES — Step 1: Questionnaire

   Questions come live from GET /pm/cycles/{id}/survey-questions (see
   useSurveyQuestions + pmApi.getSurveyQuestions). Nothing here is hardcoded:
   - `total` drives the "X of {total} answered" counter.
   - `options: string[]` → chip-select. Render ALL of them; the API never
     appends an "Other" entry, so slicing the array drops a real answer. The
     "Other…" box is ours, drawn alongside. Options that read as full sentences
     switch that row to stacked full-width checkbox rows (see isLongForm) —
     the layout follows the CONTENT, never the question id.
   - `options: null` → plain free-text box, no chips.
   - Order is stable per cycle, so questions are safely indexed by position.

   Answers only live in local state (no answer-save endpoint) until "Generate
   brief" is clicked, at which point they're handed to Step 2
   (kickoff/review) via sessionStorage — see lib/kickoffBriefStorage.
──────────────────────────────────────────────────────────────────────────── */

/** Move each answer and rejection to wherever its question sits now.
 *  The form keys both by POSITION, and adding a question slots it in before
 *  the catch-all — without this the new question inherits the catch-all's
 *  answer and rejection, and every answer after a deleted question slides
 *  onto its neighbour. A question that wasn't there before starts empty. */
function remapByQuestionId(
  value: QuestionnaireValue,
  oldIds: string[],
  questions: SurveyQuestion[],
): QuestionnaireValue {
  const answers: QuestionnaireValue["answers"] = {}
  const rejected: QuestionnaireValue["rejected"] = {}
  questions.forEach((q, newIndex) => {
    const oldIndex = oldIds.indexOf(q.id)
    if (oldIndex < 0) return
    if (value.answers[oldIndex]) answers[newIndex] = value.answers[oldIndex]
    if (value.rejected[oldIndex]) rejected[newIndex] = true
  })
  return { answers, rejected }
}

/** Question positions that carry a saved rejection. */
function flaggedRejections(questions: SurveyQuestion[]): Record<number, boolean> {
  const out: Record<number, boolean> = {}
  questions.forEach((q, i) => {
    if (q.rejected_by) out[i] = true
  })
  return out
}

export default function KickoffQuestionnairePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const router = useRouter()
  const qc = useQueryClient()
  const { data: pmData, isLoading: cycleLoading } = usePMCycleDashboard(id)
  const {
    data: surveyData,
    isLoading: questionsLoading,
    error: questionsError,
  } = useSurveyQuestions(id)

  // Answers and rejections, both keyed by array position — see
  // QuestionnaireForm for why id is not safe to key on.
  const [qValue, setQValue] = useState<QuestionnaireValue>(emptyQuestionnaireValue)

  // Both gates' state. The client answers this questionnaire, so nothing here
  // is editable or submittable until Spark has approved what they sent.
  const { data: shares } = useCycleShares(id)
  const approveShare = useApproveShare(id)
  // Send back lives on this page, next to Approve: this is where their answers
  // are actually read, so it is where the decision about them is made.
  const sendBackShare = useSendBackShare(id)
  const [sendBackOpen, setSendBackOpen] = useState(false)
  const [sendBackNote, setSendBackNote] = useState("")
  const [downloading, setDownloading] = useState(false)
  const [retryingQuestions, setRetryingQuestions] = useState(false)

  /** Try again: the AI couldn't write this cycle's questions at creation.
   *  The button is disabled while this runs, so it can't write twice. */
  const retryQuestions = async () => {
    setRetryingQuestions(true)
    try {
      await pmApi.generateSurveyQuestions(id)
      await qc.refetchQueries({ queryKey: ["pm", "survey-questions", id] })
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Questions couldn't be generated. Please try again.")
    } finally {
      setRetryingQuestions(false)
    }
  }

  /** Open the client's attachment. The signed URL expires, so it is fetched
   *  fresh on each click rather than held on the share. */
  const downloadAttachment = async () => {
    if (!share?.document_id) return
    setDownloading(true)
    try {
      const { download_url } = await documentsApi.getDownloadUrl(share.document_id)
      window.open(download_url, "_blank", "noopener,noreferrer")
    } catch {
      toast.error("Couldn't open that file. Try again in a moment.")
    } finally {
      setDownloading(false)
    }
  }
  // The client sign-off belongs to spark_internal: they are the only role
  // that can send a link, approve a response or chase one. For everyone else
  // the share simply does not exist here — no button, and none of the locks
  // it brings — because gating a cycle on a sign-off they cannot obtain would
  // strand them on a screen with a dead Continue and no way forward. The
  // server skips the same gates for the same reason.
  const { user } = useAuth()
  const sparkFlow = user?.role === "spark_internal"
  const share = sparkFlow ? shares?.questionnaire : undefined
  // Only while the client still holds the link. Once they submit they're
  // locked out, so their answers become Spark's to correct before sign-off.
  const awaitingClient = share?.status === "pending"
  const clientApproved = share?.status === "approved"
  // The client has answered but nobody has signed it off yet. Their answers are
  // shown below so there is something to actually review — approving what you
  // cannot see is not a review.
  const needsApproval = share?.status === "responded"

  // ── Doing the questionnaire without the client (spark_internal ONLY) ──
  // Either/or: Spark EITHER shares this with the client OR answers it itself.
  // The box is offered only while it has never been shared and no brief has
  // been written from it. Ticking it unlocks the answers for Spark.
  const skipClient = useSkipClient(id)
  const [skipChecked, setSkipChecked] = useState(false)
  const [skipConfirmOpen, setSkipConfirmOpen] = useState(false)
  // Already done that way: the answers are Spark's own, not the client's.
  const answeredBySpark = wentAheadWithoutClient(share)

  const cycle = (pmData as { cycle?: CycleBriefFields } | undefined)?.cycle
  // Prefer the cycle's actual name; fall back to a fiscal-year label only if
  // the name is missing.
  const fiscalLabel =
    cycle?.cycle_name ??
    (cycle?.fiscal_year ? `FY${cycle.fiscal_year} Annual Report` : "Annual Report")

  // Until a kickoff brief exists, the cycle dashboard immediately redirects back
  // here (it can't be managed yet) — so "Back" must exit to the cycles list
  // instead, or clicking it would look like a no-op.
  const backHref = cycle?.kickoff_brief ? `/pm/cycles/${id}` : "/pm/cycles"

  // A brief already exists, so going forward is "continue", not "generate".
  // Regenerating would throw away the brief, the areas of focus and every
  // concept message written for them — Step 2 owns that as a deliberate button.
  const briefExists = !!cycle?.kickoff_brief?.trim()

  // Two reasons this screen goes read-only, and they are different:
  //   - the client currently holds the link, so editing would collide;
  //   - the brief has already been drafted from these answers, so editing them
  //     changes nothing. Continue no longer regenerates, and letting someone
  //     retype an answer that can't reach anything is worse than locking it.
  const answersLocked = awaitingClient || briefExists

  // Spark before the first share prepares the questions (edit, reject, add,
  // delete) but doesn't answer them: the client does. Picks made here would be
  // neither saved nor sent, so the answers stay locked and nothing counts.
  //
  // The exception is "Skip approval": with it ticked, Spark answers them.
  const offerSkip = sparkFlow && canSkipClient(share) && !briefExists
  const skippingClient = offerSkip && skipChecked
  const preparingForClient = sparkFlow && !share && !skippingClient

  // Spark's own questions. Added before the questionnaire goes out and not
  // after: from the first share the list is what the client is answering, and
  // an answer is stored against a question id, so a set that keeps moving
  // leaves answers pointing at questions that changed. The server refuses it
  // too. Deliberately NOT tied to answersLocked — that reopens between rounds.
  const [newQuestion, setNewQuestion] = useState("")
  // Choices for the new question, and the "+ Add choice" box's text. None
  // means the client answers it in their own words.
  const [newChoices, setNewChoices] = useState<string[]>([])
  const [newChoiceDraft, setNewChoiceDraft] = useState("")
  const [savingQuestions, setSavingQuestions] = useState(false)

  /** Turn the "+ Add choice" box's text into a choice, then clear the box. */
  const addNewChoice = () => {
    const text = newChoiceDraft.trim()
    if (!text) return
    setNewChoices((prev) => [...prev, text])
    setNewChoiceDraft("")
  }
  const canEditQuestions = !share && !briefExists

  const saveQuestions = async (next: SurveyQuestion[]) => {
    setSavingQuestions(true)
    try {
      await pmApi.saveSurveyQuestions(id, next)
      qc.invalidateQueries({ queryKey: ["pm", "survey-questions", id] })
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Couldn't save the question.")
    } finally {
      setSavingQuestions(false)
    }
  }

  const addQuestion = async () => {
    const text = newQuestion.trim()
    if (!text || savingQuestions) return
    // Ids only have to be unique within the cycle; "m" keeps them clear of the
    // template's t* and the AI's g*, and unknown ids sort before the catch-all.
    const taken = new Set(questions.map((q) => q.id))
    let n = 1
    while (taken.has(`m${n}`)) n += 1
    // A choice still sitting in the box counts, so it isn't lost on Add.
    const pending = newChoiceDraft.trim()
    const options = cleanChoices(pending ? [...newChoices, pending] : newChoices)
    setNewQuestion("")
    setNewChoices([])
    setNewChoiceDraft("")
    await saveQuestions([
      ...questions,
      { id: `m${n}`, text, source: "manual", options },
    ])
  }

  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null)

  /** Delete one of Spark's own questions, showing it as "Deleting…" until the
   *  list reloads. */
  const removeQuestion = async (questionId: string) => {
    if (savingQuestions) return
    setDeletingQuestionId(questionId)
    try {
      await saveQuestions(questions.filter((q) => q.id !== questionId))
      // saveQuestions only starts the reload; wait for it so the card is gone
      // before the spinner is, instead of snapping back for a moment.
      await qc.refetchQueries({ queryKey: ["pm", "survey-questions", id] })
    } finally {
      setDeletingQuestionId(null)
    }
  }

  /** Change one question's wording and choices — any question, not only
   *  Spark's own. Allowed between rounds too (unlike adding or deleting):
   *  answers are stored by question id, so rewording never moves one.
   *  Used by every role except Spark: one card, one Save. */
  const editQuestion = async (
    questionId: string,
    text: string,
    options: string[] | null,
  ) => {
    try {
      await pmApi.editQuestions(id, [{ id: questionId, text, options }])
      await qc.refetchQueries({ queryKey: ["pm", "survey-questions", id] })
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Couldn't save the question.")
    }
  }

  // Spark only: every open question edit, and every Reject / Undo, saved
  // together from the footer bar in one request (one History entry), instead
  // of a save per card or per click. Holding rejections until Save also means
  // a quick Reject → Undo can't race two saves against each other.
  const [drafts, setDrafts] = useState<QuestionDrafts>({})
  // Rejections not saved yet, by question id: true = reject, false = bring back.
  const [pendingRejections, setPendingRejections] = useState<Record<string, boolean>>({})
  const [savingEdits, setSavingEdits] = useState(false)
  const unsavedEdits = Object.keys(drafts).length + Object.keys(pendingRejections).length

  /** Spark's Reject / Undo: the form has already flipped the card on screen.
   *  Remember it until Save — or forget it if it's back to what's saved. */
  const holdRejection = (questionId: string, rejected: boolean) => {
    const saved = !!questions.find((q) => q.id === questionId)?.rejected_by
    setPendingRejections((prev) => {
      const next = { ...prev }
      if (rejected === saved) delete next[questionId]
      else next[questionId] = rejected
      return next
    })
  }

  /** Discard: close every open edit and put every held rejection back. */
  const discardAll = () => {
    setQValue((prev) => {
      const rejected = { ...prev.rejected }
      for (const [questionId, value] of Object.entries(pendingRejections)) {
        const index = questions.findIndex((q) => q.id === questionId)
        if (index >= 0) rejected[index] = !value
      }
      return { ...prev, rejected }
    })
    setDrafts({})
    setPendingRejections({})
  }

  /** Save every open edit and held rejection in one request. Picked answers
   *  are moved onto the new choices so nothing they chose vanishes. On
   *  failure nothing is saved (the server refuses the whole batch), so the
   *  changes stay on screen. */
  const saveAllEdits = async () => {
    const edits = Object.entries(drafts).map(([questionId, draft]) => ({
      id: questionId,
      ...finishDraft(draft),
    }))
    if (edits.some((e) => !e.text)) {
      toast.error("A question can't be empty.")
      return
    }
    const rejections = Object.entries(pendingRejections).map(([questionId, rejected]) => ({
      id: questionId,
      rejected,
    }))
    setSavingEdits(true)
    try {
      await pmApi.editQuestions(id, edits, rejections)
      setQValue((prev) => {
        const answers = { ...prev.answers }
        for (const edit of edits) {
          const index = questions.findIndex((q) => q.id === edit.id)
          if (index >= 0 && answers[index]) {
            answers[index] = answerAfterOptionsChange(answers[index], edit.options)
          }
        }
        return { ...prev, answers }
      })
      await qc.refetchQueries({ queryKey: ["pm", "survey-questions", id] })
      setDrafts({})
      setPendingRejections({})
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Couldn't save your changes.")
    } finally {
      setSavingEdits(false)
    }
  }

  // Memoised because it feeds the seeding check below. `?? []` builds a fresh
  // array every render, which would make that check fire on every render and
  // overwrite whatever the PM had just typed.
  const questions = useMemo(() => surveyData?.questions ?? [], [surveyData])
  const total = surveyData?.total ?? 0

  const answeredCount = useMemo(() => countAnswered(questions, qValue), [questions, qValue])
  const required = useMemo(() => countRequired(questions, qValue), [questions, qValue])

  // When the question list changes (add, delete), carry each answer and
  // rejection along with its question. Runs before the seeding below, so a
  // seed in the same render still has the last word.
  const [knownIds, setKnownIds] = useState<string[] | null>(null)
  const idKey = questions.map((q) => q.id).join("|")
  if (questions.length && knownIds?.join("|") !== idKey) {
    if (knownIds) {
      const oldIds = knownIds
      setQValue((prev) => remapByQuestionId(prev, oldIds, questions))
    }
    setKnownIds(questions.map((q) => q.id))
  }

  // Fill the form with the client's answers the moment they SUBMIT, not when
  // they are approved — the PM has to read them to decide whether to approve.
  // Adjusted during render rather than in an effect: this is the "reset state
  // when something changes" case, and an effect here costs an extra render
  // with an empty form painted first.
  //
  // Keyed on responded_at, which does not change when the share is later
  // approved — so this seeds exactly once and the PM's own edits afterwards
  // are theirs to keep, even across a background refetch.
  const [seededFrom, setSeededFrom] = useState<string | null>(null)
  const submittedAnswers = share?.response?.answers
  const seedKey = share?.responded_at ?? null
  if (seedKey && seedKey !== seededFrom && questions.length && submittedAnswers?.length) {
    setSeededFrom(seedKey)
    const fromAnswers = valueFromAnswers(questions, submittedAnswers)
    setQValue({
      ...fromAnswers,
      rejected: { ...fromAnswers.rejected, ...flaggedRejections(questions) },
    })
  }

  // Rejections are saved on the questions now, so a refresh brings them back.
  // Re-applied whenever the saved flags change (after each save's refetch).
  // Only ever ADDS: an Undo clears the local mark first and the flag after,
  // and this must not put back what the PM just took away. Spark's held
  // (unsaved) rejections win over the saved flags, so a reload in between —
  // e.g. after adding a question — doesn't undo what Spark just clicked.
  const [flagsSeeded, setFlagsSeeded] = useState<string | null>(null)
  const flagKey = questions.map((q) => `${q.id}:${q.rejected_by ?? ""}`).join("|")
  if (questions.length && flagKey !== flagsSeeded) {
    setFlagsSeeded(flagKey)
    const held: Record<number, boolean> = {}
    questions.forEach((q, i) => {
      if (q.id in pendingRejections) held[i] = pendingRejections[q.id]
    })
    setQValue((prev) => ({
      ...prev,
      rejected: { ...prev.rejected, ...flaggedRejections(questions), ...held },
    }))
  }

  /** Record a rejection as it happens. The form has already flipped it on
   *  screen; on failure that is reverted, so the screen never shows a
   *  rejection that was not saved. */
  const saveRejection = async (questionId: string, rejected: boolean) => {
    try {
      await pmApi.setQuestionRejection(id, questionId, rejected)
      qc.invalidateQueries({ queryKey: ["pm", "survey-questions", id] })
    } catch (err) {
      const index = questions.findIndex((q) => q.id === questionId)
      if (index >= 0) {
        setQValue((prev) => ({ ...prev, rejected: { ...prev.rejected, [index]: !rejected } }))
      }
      toast.error((err as { message?: string })?.message || "Couldn't save that.")
    }
  }

  const progressPct = required > 0 ? Math.round((answeredCount / required) * 100) : 0

  // `required > 0` also blocks the everything-rejected case, which would
  // otherwise generate a brief from an empty answer set.
  const allAnswered = isComplete(questions, qValue)
  // Three things gate generation now:
  //   - every question answered;
  //   - any attached doc finished uploading (generate-brief reads the cycle's
  //     doc, so it must land first — an upload ERROR doesn't block, the doc is
  //     simply not attached);
  //   - the client has answered and Spark has approved. The server enforces
  //     this one too; the disabled button is only the courteous half.
  //   - the client has answered and Spark has approved. The server enforces
  //     this one too; the disabled button is only the courteous half.
  //
  // `allAnswered` works for a client submission too: the questions they skipped
  // come back marked rejected, which takes them out of the denominator — so a
  // 10-of-12 submission reads as complete rather than permanently short.
  // Without the sign-off in play this is the rule the wizard always had:
  // answer everything, then continue.
  // Unsaved question edits also block it: the brief would be drafted from
  // the old wording.
  const canGenerate =
    allAnswered &&
    unsavedEdits === 0 &&
    !skipClient.isPending &&
    (!sparkFlow || clientApproved || needsApproval || skippingClient)

  const [approveOpen, setApproveOpen] = useState(false)

  const handleGenerate = async () => {
    if (!canGenerate) return
    // Doing it without the client can't be undone (it can't be shared
    // afterwards), so it is asked first, like approving.
    if (skippingClient && !skipConfirmOpen) {
      setSkipConfirmOpen(true)
      return
    }
    if (skippingClient) {
      try {
        await skipClient.mutateAsync("questionnaire")
      } catch {
        setSkipConfirmOpen(false)
        return // the hook has already toasted; stay put
      }
      setSkipConfirmOpen(false)
    }
    // Approving is the signature the rest of the wizard is gated on, so it is
    // never a side effect of clicking Continue — ask first.
    if (needsApproval && !approveOpen) {
      setApproveOpen(true)
      return
    }
    setApproveOpen(false)
    // One button, two steps: sign the client's answers off, then carry on with
    // them. Splitting these made the PM approve in a dialog and then hunt for
    // the button that was disabled a second ago.
    if (needsApproval) {
      try {
        await approveShare.mutateAsync("questionnaire")
      } catch {
        return // the hook has already toasted; stay put rather than half-proceed
      }
    }
    storeKickoffAnswers(id, buildPayload(questions, qValue), { generate: !briefExists })
    router.push(`/pm/cycles/${id}/kickoff/review`)
  }

  if (cycleLoading || questionsLoading) return <PageLoader />

  const status = (questionsError as { status?: number } | null)?.status

  return (
    <div>
      <div className="space-y-6">
        {/* ── Header ── */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Link href={backHref}>
              <Button variant="outline" size="icon" className="mt-0.5 h-9 w-9 shrink-0">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Cycle Setup
              </p>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                Strategic Brief &amp; Areas of Focus
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {fiscalLabel} · Set the strategic direction before departments begin.
              </p>
            </div>
          </div>

          {/* Client sign-off. The client answers these questions, so this gate
              comes before anything else on the page can be finished. */}
          {sparkFlow && !questionsError && total > 0 && (
            <div className="flex shrink-0 items-center gap-2">
              <KickoffHistoryButton cycleId={id} stage="questionnaire" />
              {/* Rule: nothing is shared until it's saved. The client's link
                  is built from the saved questions only. */}
              {/* Hidden while "Skip approval" is ticked: sharing and skipping the
                  client are opposite choices (Label Check run, 2026-12-17). */}
              {!skippingClient && (
                <ShareWithClientButton
                  cycleId={id}
                  stage="questionnaire"
                  share={share}
                  blockedReason={unsavedEdits > 0 ? "Save your question changes first" : undefined}
                />
              )}
            </div>
          )}
        </div>

        {/* ── Stepper ── */}
        {/* Three steps only in Spark's flow, where the brief is signed off
            before the areas of focus are written from it. Everyone else keeps
            both on one screen, so showing a third here would promise a step
            that never arrives. */}
        <KickoffStepper current={1} steps={sparkFlow ? 3 : 2} />

        {/* ── Access error (403 / 404) ── */}
        {questionsError && (
          <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5">
            <ShieldAlert className="h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold text-red-800">
                {status === 403
                  ? "You don't have access to this cycle"
                  : "Cycle not found"}
              </p>
              <p className="mt-0.5 text-sm text-red-700">
                {status === 403
                  ? "This cycle belongs to a different project manager."
                  : "It may have been removed, or the link is incorrect."}
              </p>
              <Link href="/pm/cycles" className="mt-3 inline-block">
                <Button size="sm" variant="outline" className="border-red-300 text-red-700 hover:bg-red-100">
                  Back to All Cycles
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* ── No questions: the AI failed when the cycle was created ── */}
        {/* Written synchronously at creation, so an empty set never means
            "still writing". There are no fallback questions: offer Try again. */}
        {!questionsError && surveyData && total === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-muted p-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <p className="font-semibold text-foreground">Questions couldn&apos;t be generated</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {retryingQuestions
                ? "Writing the questions… this can take up to a minute."
                : "The AI couldn't write this cycle's questions. Try again."}
            </p>
            <Button onClick={retryQuestions} disabled={retryingQuestions}>
              {retryingQuestions ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              {retryingQuestions ? "Generating…" : "Try again"}
            </Button>
          </div>
        )}

        {/* ── Questionnaire ── */}
        {!questionsError && total > 0 && (
          <>
            {/* The client's answers are waiting to be signed off. Say so above
                them — otherwise a read-only form full of text nobody typed
                here reads as a bug. */}
            {needsApproval && (
              // Louder than the other banners on purpose: this one says a
              // person did something and it is now your turn. The amber
              // "with the client" state is a status; this is a prompt.
              <div className="flex items-start gap-3 rounded-2xl border-2 border-green-400 bg-green-50 p-5 shadow-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100">
                  <CheckCircle2 className="h-5 w-5 text-green-700" />
                </span>
                <div>
                  <p className="text-base font-bold text-green-900">
                    Answered by client
                  </p>
                  <p className="mt-0.5 text-sm text-green-800">
                    Their answers are below. Edit anything that needs correcting, then
                    &ldquo;Approve &amp; generate brief&rdquo; signs them off and drafts
                    the brief from them.
                  </p>
                </div>
              </div>
            )}

            {/* Intro + progress */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-foreground">
                  {answeredBySpark
                    ? "Your answers"
                    : briefExists || needsApproval
                      ? "The client's answers"
                      : "A few quick questions"}
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {briefExists
                    ? "The brief has already been drafted from these. To change them, use Regenerate on the next step."
                    : needsApproval
                      ? "Sent back by the client. Edit them if anything needs correcting — these are what the brief is drafted from."
                      : preparingForClient
                        ? "Check the questions before sending them. Edit, reject or add questions here; the client picks the answers."
                        : "Pick the closest option for each — or write your own. Your answers shape the AI-drafted brief."}
                </p>
              </div>
              {!preparingForClient && (
              <div className="shrink-0 text-right">
                <p className="text-sm font-medium text-muted-foreground">
                  <span className="text-foreground">{answeredCount}</span> of {required} answered
                </p>
                <div className="mt-1.5 h-1.5 w-32 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
              )}
            </div>

            {/* Question cards — shared with the client's own page, so the
                two never drift in how an answer is shaped. */}
            <QuestionnaireForm
              questions={questions}
              value={qValue}
              onChange={setQValue}
              readOnly={answersLocked}
              answersReadOnly={preparingForClient}
              // Delete: Spark's own questions only. The client's adopted ones
              // are stored as "manual" too, so ownership is stated rather
              // than inferred from the source.
              editableQuestionIds={questions
                .filter((q) => q.source === "manual")
                .map((q) => q.id)}
              onRemoveQuestion={canEditQuestions ? removeQuestion : undefined}
              // Edit: every question, whenever the form is open — before the
              // first send and between rounds. The form is read-only while
              // the client holds the link and once the brief exists.
              // Spark saves all open edits at once from the footer; everyone
              // else saves each card on its own.
              {...(sparkFlow
                ? { drafts, onDraftsChange: setDrafts }
                : { onEditQuestion: editQuestion })}
              // Spark's Reject / Undo wait for Save changes; everyone
              // else's save straight away.
              onToggleRejected={sparkFlow ? holdRejection : saveRejection}
              unsavedRejectionIds={Object.keys(pendingRejections)}
              deletingQuestionId={deletingQuestionId}
            />

            {/* Says WHY the add box is gone. Without this the box simply
                vanishes once the questionnaire is shared, which reads as a bug
                rather than a rule — and the rule is invisible everywhere else
                on the page. */}
            {!canEditQuestions && share && (
              <p className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                The question set is settled — it has gone to the client and an
                answer is stored against each question, so questions can&apos;t
                be added or deleted now. You can still edit a question&apos;s
                wording and choices. Re-share if something important is
                missing; that sends a fresh link.
              </p>
            )}

            {/* Spark's own questions. Only before it goes out — once the client
                has the list, changing it would leave their answers pointing at
                questions that no longer exist. */}
            {canEditQuestions && (
              <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-4">
                <p className="text-sm font-semibold text-foreground">
                  Add your own question
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Goes to the client with the rest. Add choices for them to pick
                  from, or leave none and they&apos;ll answer in their own words.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addQuestion()
                      }
                    }}
                    placeholder="e.g. Which three achievements should lead this year's report?"
                    className="h-9 min-w-[18rem] flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-indigo-400"
                  />
                  <Button
                    type="button"
                    disabled={!newQuestion.trim() || savingQuestions}
                    onClick={addQuestion}
                    className="h-9 bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    {savingQuestions ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    Add question
                  </Button>
                </div>
                {/* Choices — same pills and "+ Add choice" box as editing a
                    question, so adding and editing look alike. */}
                <div className="mt-3 flex flex-wrap gap-2">
                  {newChoices.map((choice, idx) => (
                    <span
                      key={idx}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground"
                    >
                      {choice}
                      <button
                        type="button"
                        onClick={() => setNewChoices((prev) => prev.filter((_, k) => k !== idx))}
                        title={`Remove "${choice}"`}
                        className="text-muted-foreground transition-colors hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={newChoiceDraft}
                    onChange={(e) => setNewChoiceDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addNewChoice()
                      }
                    }}
                    onBlur={addNewChoice}
                    placeholder="+ Add choice (optional)"
                    aria-label="Add a choice to the new question"
                    className="min-w-[12rem] max-w-full rounded-full border border-dashed border-muted-foreground/40 bg-background px-3.5 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-indigo-400"
                  />
                </div>
              </div>
            )}

            {/* The client attaches the strategic brief on their own link, so
                there is no upload here. But it is not nothing to show: the
                brief generator summarises this file as the first of its three
                LLM calls, so approving these answers approves its influence
                on the brief too. Read-only — if it is the wrong file, Send
                back with a note and the client replaces it. */}
            {share?.document_name && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {share.document_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Your client attached this — it will guide the brief.
                    </p>
                  </div>
                </div>
                {share.document_id && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={downloading}
                    onClick={downloadAttachment}
                  >
                    {downloading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Download
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Sticky footer bar ──
          Bleeds past the shell's px-8/py-8 padding (-mx-8 -mb-8) so it spans the
          full content area and sits flush at the bottom, while its inner content
          re-pads (px-8) to align its edges with the full-width cards above. */}
      <div className="sticky bottom-0 z-10 -mx-8 -mb-8 mt-8 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex items-center justify-between gap-4 px-8 py-3">
          <Link href={backHref}>
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </Link>
          <div className="flex items-center gap-4">
            {/* Spark's one Save for every open question edit. */}
            {unsavedEdits > 0 && (
              <div className="flex items-center gap-2 border-r pr-4">
                <span className="text-sm font-medium text-amber-700 tabular-nums">
                  {unsavedEdits} unsaved {unsavedEdits === 1 ? "change" : "changes"}
                </span>
                <Button
                  variant="outline"
                  disabled={savingEdits}
                  onClick={discardAll}
                >
                  Discard
                </Button>
                <Button
                  disabled={savingEdits}
                  onClick={saveAllEdits}
                  className="bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  {savingEdits ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save changes
                </Button>
              </div>
            )}
            {/* Same box and words as the areas step. Unticking locks the
                answers again; what was picked stays on screen, unsaved. */}
            {offerSkip && total > 0 && (
              <Checkbox
                id="skip-client-questionnaire"
                checked={skipChecked}
                onCheckedChange={setSkipChecked}
                disabled={skipClient.isPending}
                label="Skip approval"
                className="max-w-sm"
              />
            )}
            {total > 0 && !preparingForClient && (
              <span className="text-sm font-medium text-muted-foreground tabular-nums">
                {answeredCount}/{required} answered
              </span>
            )}
            {needsApproval && (
              <Button
                variant="outline"
                onClick={() => setSendBackOpen(true)}
                // Same rule as Share: nothing goes to the client until it's
                // saved — the link they get back shows the saved questions.
                disabled={unsavedEdits > 0}
                title={
                  unsavedEdits > 0
                    ? "Save your question changes first"
                    : "Return these answers to the client with a note"
                }
              >
                <Undo2 className="h-4 w-4" /> Send back
              </Button>
            )}
            <Button
              onClick={handleGenerate}
              disabled={!canGenerate}
              title={
                unsavedEdits > 0
                  ? "Save your question changes first"
                  : // Without the sign-off in play there is only one reason this
                    // can be off, and it is not the client. Same when Spark is
                    // answering the questions itself.
                    !sparkFlow || skippingClient
                  ? (!allAnswered ? "Answer every question to continue" : undefined)
                  : share?.status === "pending"
                    ? "Waiting on the client's answers"
                    : !share
                      ? "Share the questionnaire with the client first, or tick Skip approval to answer it yourself"
                      : !needsApproval && !allAnswered
                        ? "Answer every question to continue"
                        : undefined
              }
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {approveShare.isPending || skipClient.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : briefExists ? (
                <ArrowRight className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {needsApproval
                ? briefExists
                  ? "Approve & continue"
                  : "Approve & generate brief"
                : briefExists
                  ? "Continue"
                  : "Generate brief"}
            </Button>
          </div>
        </div>
      </div>

      {/* Send back — the note that goes with it. A dialog rather than an inline
          box because the footer is sticky and has no room for a textarea. */}
      <Dialog open={sendBackOpen} onOpenChange={setSendBackOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Send these answers back</DialogTitle>
            <DialogDescription>
              They&apos;ll get an email with your note. Their answers stay on the page
              so they can edit rather than start again.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              What should they change?
            </label>
            <Textarea
              value={sendBackNote}
              onChange={(e) => setSendBackNote(e.target.value)}
              rows={4}
              autoFocus
              placeholder="e.g. Answer 3 is too vague — we need specific numbers."
              className="text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              disabled={sendBackShare.isPending}
              onClick={() => {
                setSendBackOpen(false)
                setSendBackNote("")
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={sendBackShare.isPending || !sendBackNote.trim()}
              onClick={() =>
                sendBackShare.mutate(
                  { stage: "questionnaire", comment: sendBackNote.trim() },
                  {
                    onSuccess: () => {
                      setSendBackOpen(false)
                      setSendBackNote("")
                    },
                  },
                )
              }
              className="bg-amber-600 text-white hover:bg-amber-700"
            >
              {sendBackShare.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Undo2 className="h-4 w-4" />
              )}
              Send back with this note
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Answering it without the client. Asked first because it is one way:
          a questionnaire Spark answered can't be sent to the client after. */}
      <Dialog
        open={skipConfirmOpen}
        onOpenChange={(open) => {
          if (!skipClient.isPending) setSkipConfirmOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Answer this yourself?</DialogTitle>
            <DialogDescription>
              The client won&apos;t be asked for the questionnaire, and it
              can&apos;t be shared with them afterwards. The brief is drafted
              from your answers.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              disabled={skipClient.isPending}
              onClick={() => setSkipConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={skipClient.isPending}
              onClick={handleGenerate}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {skipClient.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Generate brief
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Approving the client's answers — the signature the brief is drafted
          from, and the thing every later step is gated on. */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve the client&apos;s answers?</DialogTitle>
            <DialogDescription>
              This signs off what they sent and drafts the strategic brief from it.
              It can&apos;t be undone — send it back instead if anything still needs
              their eyes.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              disabled={approveShare.isPending}
              onClick={() => setApproveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={approveShare.isPending}
              onClick={handleGenerate}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {approveShare.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Approve &amp; continue
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
