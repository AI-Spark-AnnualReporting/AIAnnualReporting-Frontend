"use client"

import { useAiStep } from "@/hooks/useAiStep"
import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { use, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useIsMutating } from "@tanstack/react-query"
import {
  useSession,
  useOutline,
  useGenerateOutline,
  useGenerateDraft,
  OUTLINE_PATCH_KEY,
} from "@/hooks/useSessions"
import {
  canEditSession,
  isSessionSubmitted,
  hasDraft,
  isOutlineStale,
  draftAction,
  type DraftAction,
} from "@/lib/session"
import { OutlineHeadingCard } from "./OutlineHeadingCard"
import { OutlineBuildLoader } from "@/components/department/outline-build-loader"
import { DraftBuildLoader } from "@/components/department/draft-build-loader"
import { PageLoader } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  ArrowLeft,
  Loader2,
  RefreshCw,
  Lock,
  AlertTriangle,
  ArrowRight,
  FileText,
} from "lucide-react"
import { toast } from "sonner"

const DRAFT_ACTION_LABELS: Record<DraftAction, string> = {
  generate: "Generate draft",
  open: "Open draft",
  rebuild: "Rebuild draft",
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function OutlinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()

  const { data, isLoading: sessionLoading } = useSession(id)
  const {
    data: outlineData,
    isLoading: outlineLoading,
    refetch: refetchOutline,
  } = useOutline(id)
  const generateOutline = useGenerateOutline()
  const generateDraft = useGenerateDraft()
  const outlineCredits = useAiStep("annual.outline")
  const draftCredits = useAiStep("annual.department_draft")

  const savingCount = useIsMutating({ mutationKey: OUTLINE_PATCH_KEY })
  const savingRef = useRef(0)
  useEffect(() => {
    savingRef.current = savingCount
  }, [savingCount])

  // Set once the user renames any heading/subheading this visit: a rename
  // changes what the draft should say, an untouched outline doesn't. Reset after
  // a rebuild. The state updates the button label; the ref lets handleContinue
  // read the latest value after it has waited for saves.
  const outlineEditedRef = useRef(false)
  const [outlineEdited, setOutlineEdited] = useState(false)
  const markOutlineEdited = (edited: boolean) => {
    outlineEditedRef.current = edited
    setOutlineEdited(edited)
  }

  const [regenOpen, setRegenOpen] = useState(false)
  const [rebuildOpen, setRebuildOpen] = useState(false)
  // Only shown when generation failed and there is no outline yet.
  const [genError, setGenError] = useState(false)

  const session = data?.session
  const outline = outlineData?.outline ?? null
  // The backend derives `editable` from status (true until submitted) — this
  // page's own status check is ANDed in so the two can never disagree about a
  // session the user shouldn't be touching.
  const editable = canEditSession(session?.status) && (outlineData?.editable ?? true)
  const hasAnswers = (session?.answers ?? []).some((a) => a.answer && a.answer.trim().length > 0)
  const draftExists = hasDraft(session)
  const shownAction = draftAction(draftExists, outlineEdited)

  const runGenerate = async () => {
    setGenError(false)
    try {
      await generateOutline.mutateAsync(id)
    } catch (err) {
      const e = err as { status?: number; error?: string; message?: string }
      if (e?.status === 400 && e?.error === "no_answers") {
        toast.error("Answer at least one question first.")
      } else {
        toast.error(e?.message || "Couldn't build the outline. Please try again.")
      }
      // Show the retry screen only when we have nothing to fall back to.
      if (!outline) setGenError(true)
    }
  }

  // Auto-generate on arrival: the previous step routes here, and generation
  // kicks off automatically — there is no separate "Generate" button.
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (autoStartedRef.current) return
    if (sessionLoading || outlineLoading) return
    if (!session || outline || !hasAnswers) return
    // A read-only viewer can now reach this page via the step nav. Never fire a
    // generate on a locked session — it would just eat a 409.
    if (!canEditSession(session.status)) return
    if (generateOutline.isPending || genError) return
    // Not started when the company can't afford it; the reason shows instead.
    if (outlineCredits.blocked) return
    autoStartedRef.current = true
    runGenerate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLoading, outlineLoading, session, outline, hasAnswers, genError, outlineCredits.blocked])

  /** Open the draft, building it first when needed. Replacing an existing
   *  draft waits for `confirmed`, because the user's edits in it are lost. */
  const handleContinue = async (confirmed = false) => {
    // Commit any in-flight rename before deciding whether the draft is stale.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    // Let the just-triggered blur PATCH register, then wait for all saves to settle.
    await delay(60)
    while (savingRef.current > 0) await delay(60)

    // Rebuild the draft only when there's a reason to: no draft yet (first pass),
    // or the user renamed a heading/subheading since it was built. An untouched
    // outline just opens the existing draft — no needless LLM regeneration, and
    // no clobbering of the user's draft edits.
    const action = draftAction(draftExists, outlineEditedRef.current)
    // A rename was still saving when "Open draft" was clicked. Stay here so the
    // user sees "Rebuild draft" before anything rewrites their draft.
    if (shownAction === "open" && action === "rebuild") {
      toast.info("Heading saved. Your draft needs a rebuild to match it.")
      return
    }
    const needsDraft = action !== "open"
    if (needsDraft && draftCredits.reason) {
      toast.error("Not enough AI credits", { description: draftCredits.reason })
      return
    }

    if (action === "rebuild" && !confirmed) {
      setRebuildOpen(true)
      return
    }

    try {
      if (needsDraft) {
        await generateDraft.mutateAsync(id)
        markOutlineEdited(false)
      }
      router.push(`/department/sessions/${id}/draft`)
    } catch (err) {
      const e = err as { status?: number; error?: string; message?: string }
      if (e?.status === 409 && e?.error === "outline_required") {
        // Backend lost the outline — refetch (auto-generation will restart).
        autoStartedRef.current = false
        await refetchOutline()
      } else {
        toast.error(e?.message || "Couldn't generate the draft. Please try again.")
      }
    }
  }

  if (sessionLoading || outlineLoading) return <PageLoader />
  if (!session)
    return <EmptyState title="Session not found" description="This session doesn't exist or you don't have access." />

  const isRtl = (session.content_language ?? "english") === "arabic"
  const busyContinue = generateDraft.isPending || savingCount > 0
  // `?? []` guards the same hazard as the card's subheadings: the outline is an
  // unvalidated LLM-generated blob, so `headings` is not guaranteed to be there.
  const sortedHeadings = [...(outline?.headings ?? [])].sort((a, b) => a.order - b.order)

  // Full-screen loader while building the outline (or in the brief window
  // before auto-generation kicks off). The canEditSession check mirrors the
  // auto-generate guard — without it a locked session with no outline would
  // spin here forever, waiting for a generate that will never fire.
  const showLoader =
    generateOutline.isPending ||
    (!outline && !genError && !outlineCredits.blocked && hasAnswers && canEditSession(session.status))

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {showLoader && <OutlineBuildLoader />}
      {/* The footer button can (re)build the draft before routing to it — cover the screen
          with the draft loader for that wait, same as the outline build. */}
      {generateDraft.isPending && <DraftBuildLoader />}

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/department/sessions/${id}`}>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-xl border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Headings &amp; Subheadings — {session.department_name}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Built from your answers. You can rename headings and subheadings — you can&apos;t add, remove, or reorder them.
            </p>
          </div>
        </div>
        {/* Editable users reach the draft via the button below; a locked (submitted)
            viewer has no footer, so this is their only way through to it. */}
        {draftExists && !editable && (
          <Link href={`/department/sessions/${id}/draft`} className="shrink-0">
            <Button
              variant="outline"
              className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <FileText className="mr-2 h-4 w-4" /> View submitted report
            </Button>
          </Link>
        )}
      </div>

      {showLoader ? null : !outline && outlineCredits.blocked && hasAnswers ? (
        /* ── Not built: the company can't afford the AI step right now ── */
        <EmptyState
          icon={AlertTriangle}
          title="The outline can't be built yet"
          description={outlineCredits.reason ?? ""}
        />
      ) : genError && !outline ? (
        /* ── Generation failed, nothing to show ── */
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't build the outline"
          description="Something went wrong while generating your outline. Please try again."
          action={
            <Button className="bg-indigo-600 text-white hover:bg-indigo-700" onClick={runGenerate} disabled={outlineCredits.blocked}>
              <RefreshCw className="mr-2 h-4 w-4" /> Try again
            </Button>
          }
        />
      ) : !outline ? (
        /* ── No answers to build from (shouldn't happen via the normal flow) ── */
        <EmptyState
          icon={AlertTriangle}
          title="No answers yet"
          description="Answer at least one question before building your outline."
          action={
            <Link href={`/department/sessions/${id}`}>
              <Button className="bg-indigo-600 text-white hover:bg-indigo-700">
                <ArrowLeft className="mr-2 h-4 w-4" /> Back to Workspace
              </Button>
            </Link>
          }
        />
      ) : (
        /* ── Outline present (editable or read-only) ── */
        <div className="space-y-4">
          {/* The flow is non-linear, so editing answers after building the
              outline is normal — but nothing rebuilds itself, so say so. */}
          {editable && isOutlineStale(session) && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p className="text-xs leading-relaxed text-amber-800">
                <span className="font-semibold">Your answers changed after these headings were built.</span>{" "}
                Regenerate to rebuild them from your latest answers — this discards any renames{draftExists ? " and deletes your draft" : ""}.
              </p>
            </div>
          )}

          {!editable && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
              <Lock className="h-4 w-4 shrink-0" />
              {isSessionSubmitted(session.status)
                ? "This report has been submitted — the outline can no longer be changed."
                : "This outline can't be edited right now."}
            </div>
          )}

          {sortedHeadings.map((heading) => (
            <OutlineHeadingCard
              key={heading.id}
              sessionId={id}
              heading={heading}
              isRtl={isRtl}
              readOnly={!editable}
              onLocked={() => refetchOutline()}
              onEdited={() => markOutlineEdited(true)}
            />
          ))}

          {/* Only editable sessions get the footer; a locked one reaches the
              draft via the header's "View submitted report". This is the single forward
              action — it (re)builds the draft only when needed (see handleContinue)
              and otherwise just opens it. */}
          {editable && (
            <div className="flex flex-col items-stretch gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="outline"
                className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                onClick={() => setRegenOpen(true)}
                disabled={busyContinue || outlineCredits.blocked}
                title={outlineCredits.reason ?? undefined}
              >
                <RefreshCw className="mr-2 h-4 w-4" /> Regenerate Outline
              </Button>
              <Button
                className="bg-indigo-600 text-white hover:bg-indigo-700"
                onClick={() => handleContinue()}
                // Commit an in-flight rename before the click steals focus.
                onMouseDown={() => (document.activeElement as HTMLElement | null)?.blur?.()}
                disabled={busyContinue}
              >
                {generateDraft.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="mr-2 h-4 w-4" />
                )}
                {DRAFT_ACTION_LABELS[shownAction]}
              </Button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={rebuildOpen}
        onOpenChange={setRebuildOpen}
        title="Rebuild the draft?"
        description="This writes the draft again from your new headings. Your current draft, including any edits you made, will be replaced."
        confirmLabel="Rebuild draft"
        cancelLabel="Keep current"
        variant="destructive"
        onConfirm={() => {
          setRebuildOpen(false)
          void handleContinue(true)
        }}
      />

      <ConfirmDialog
        open={regenOpen}
        onOpenChange={setRegenOpen}
        title="Regenerate outline?"
        description={
          draftExists
            ? "This rebuilds the outline from scratch. Any titles you renamed will be lost, and your current draft — including any edits to it — is deleted. You'll generate a new draft from the new outline."
            : "This rebuilds the outline from scratch. Any titles you renamed will be lost."
        }
        confirmLabel="Regenerate"
        cancelLabel="Keep current"
        variant="destructive"
        isLoading={generateOutline.isPending}
        onConfirm={async () => {
          setRegenOpen(false)
          await runGenerate()
        }}
      />
    </div>
  )
}
