"use client"

import { useEffect, useRef, useState } from "react"
import { useIsMutating } from "@tanstack/react-query"
import { AlertTriangle, ArrowRight, Loader2, Lock, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { OutlineHeadingCard } from "@/app/(protected)/department/sessions/[id]/outline/OutlineHeadingCard"
import { DraftBuildLoader } from "@/components/department/draft-build-loader"
import { OutlineBuildLoader } from "@/components/department/outline-build-loader"
import { WorkspaceButton } from "@/components/pm/departments/WorkspaceBar"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useAiStep } from "@/hooks/useAiStep"
import { useRefreshDepartment } from "@/hooks/useDepartmentWorkspace"
import { OUTLINE_PATCH_KEY, useGenerateDraft, useGenerateOutline, useOutline } from "@/hooks/useSessions"
import {
  canEditSession,
  draftAction,
  hasDraft,
  isOutlineStale,
  isSessionSubmitted,
  type DraftAction,
} from "@/lib/session"
import type { Session } from "@/types"

const DRAFT_ACTION_LABELS: Record<DraftAction, string> = {
  generate: "Generate draft",
  open: "Open draft",
  rebuild: "Rebuild draft",
}

/** Waits a moment, so a heading rename that is still saving can register. */
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface HeadingsStepProps {
  session: Session
  /** At least one question has a real answer, so headings can be built. */
  hasAnswers: boolean
  /** Opens the Draft step once the draft is ready. */
  onOpenDraft: () => void
}

/**
 * The Headings step: the department page's "Headings & Subheadings" screen,
 * inside the workspace. The headings are built from the answers on arrival;
 * they can be renamed but not added, removed or reordered. The one button at
 * the bottom writes the draft (or opens it, or rebuilds it after a rename).
 */
export function HeadingsStep({ session, hasAnswers, onOpenDraft }: HeadingsStepProps) {
  const id = session.session_id
  const { data: outlineData, isLoading, refetch: refetchOutline } = useOutline(id)
  const generateOutline = useGenerateOutline()
  const generateDraft = useGenerateDraft()
  const refresh = useRefreshDepartment(id)
  const outlineCredits = useAiStep("annual.outline")
  const draftCredits = useAiStep("annual.department_draft")

  // How many heading renames are still saving. The ref lets continueToDraft
  // read the latest number while it waits.
  const savingCount = useIsMutating({ mutationKey: OUTLINE_PATCH_KEY })
  const savingRef = useRef(0)
  useEffect(() => {
    savingRef.current = savingCount
  }, [savingCount])

  // Set once a heading is renamed this visit: a rename changes what the draft
  // should say, so the button turns into "Rebuild draft".
  const outlineEditedRef = useRef(false)
  const [outlineEdited, setOutlineEdited] = useState(false)
  const markOutlineEdited = (edited: boolean) => {
    outlineEditedRef.current = edited
    setOutlineEdited(edited)
  }

  const [regenOpen, setRegenOpen] = useState(false)
  const [rebuildOpen, setRebuildOpen] = useState(false)
  // Only shown when building failed and there are no headings to fall back to.
  const [buildFailed, setBuildFailed] = useState(false)

  const outline = outlineData?.outline ?? null
  const canEdit = canEditSession(session.status)
  const editable = canEdit && (outlineData?.editable ?? true)
  const draftExists = hasDraft(session)
  const shownAction = draftAction(draftExists, outlineEdited)

  /** Builds (or rebuilds) the headings from the answers. */
  const buildHeadings = async () => {
    setBuildFailed(false)
    try {
      await generateOutline.mutateAsync(id)
      markOutlineEdited(false)
      await refresh()
    } catch (err) {
      const e = err as { status?: number; error?: string; message?: string }
      if (e?.status === 400 && e?.error === "no_answers") toast.error("Answer at least one question first.")
      else toast.error(e?.message || "Couldn't build the headings. Please try again.")
      if (!outline) setBuildFailed(true)
    }
  }

  // Build the headings on arrival when there are none, as the department page
  // does. Never on a locked department, or when the company can't afford it.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (autoStarted.current || isLoading) return
    if (outline || !hasAnswers || !canEdit) return
    if (generateOutline.isPending || buildFailed || outlineCredits.blocked) return
    autoStarted.current = true
    // Started just after this render, not inside it: building sets state.
    queueMicrotask(() => void buildHeadings())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, outline, hasAnswers, canEdit, buildFailed, outlineCredits.blocked])

  /** Opens the draft, writing it first when needed. Replacing an existing
   *  draft waits for `confirmed`, because the edits in it are lost. */
  const continueToDraft = async (confirmed = false) => {
    // Save a rename that is still being typed, then wait for every save.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    await delay(60)
    while (savingRef.current > 0) await delay(60)

    const action = draftAction(draftExists, outlineEditedRef.current)
    // A rename was still saving when "Open draft" was clicked: stay, so the
    // user sees "Rebuild draft" before anything rewrites their draft.
    if (shownAction === "open" && action === "rebuild") {
      toast.info("Heading saved. Your draft needs a rebuild to match it.")
      return
    }
    if (action === "open") {
      onOpenDraft()
      return
    }
    if (draftCredits.reason) {
      toast.error("Not enough AI credits", { description: draftCredits.reason })
      return
    }
    if (action === "rebuild" && !confirmed) {
      setRebuildOpen(true)
      return
    }
    try {
      await generateDraft.mutateAsync(id)
      markOutlineEdited(false)
      await refresh()
      onOpenDraft()
    } catch (err) {
      const e = err as { status?: number; error?: string }
      if (e?.status === 409 && e?.error === "outline_required") {
        // The headings went missing on the server: load again, and they rebuild.
        autoStarted.current = false
        await refetchOutline()
      }
      // useGenerateDraft has already shown any other error.
    }
  }

  const building = generateOutline.isPending || (!outline && !buildFailed && !outlineCredits.blocked && hasAnswers && canEdit)
  const busy = generateDraft.isPending || savingCount > 0
  const isRtl = (session.content_language ?? "english") === "arabic"
  // The headings are AI-made data, so `headings` may be missing.
  const headings = [...(outline?.headings ?? [])].sort((a, b) => a.order - b.order)

  if (isLoading) return null

  return (
    <section className="space-y-4">
      {building && <OutlineBuildLoader />}
      {generateDraft.isPending && <DraftBuildLoader />}

      <div>
        <h2 className="text-base font-bold text-[#1A1D2E]">Headings &amp; Subheadings</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Built from the answers. You can rename headings and subheadings. You can&apos;t add, remove or reorder them.
        </p>
      </div>

      {building ? null : !outline ? (
        <HeadingsEmptyState
          hasAnswers={hasAnswers}
          creditsReason={outlineCredits.reason}
          buildFailed={buildFailed}
          onTryAgain={() => void buildHeadings()}
        />
      ) : (
        <>
          {editable && isOutlineStale(session) && (
            <p className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <span className="font-semibold">The answers changed after these headings were built.</span>{" "}
                Regenerate to rebuild them from the latest answers. This discards any renames
                {draftExists ? " and deletes the draft" : ""}.
              </span>
            </p>
          )}
          {!editable && (
            <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
              <Lock className="h-4 w-4 shrink-0" />
              {isSessionSubmitted(session.status)
                ? "This report has been submitted. The headings can no longer be changed."
                : "These headings can't be edited right now."}
            </p>
          )}

          {headings.map((heading) => (
            <OutlineHeadingCard
              key={heading.id}
              sessionId={id}
              heading={heading}
              isRtl={isRtl}
              readOnly={!editable}
              onLocked={() => void refetchOutline()}
              onEdited={() => markOutlineEdited(true)}
            />
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            {editable ? (
              <WorkspaceButton
                onClick={() => setRegenOpen(true)}
                disabled={busy || outlineCredits.blocked}
                title={outlineCredits.reason ?? undefined}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate Outline
              </WorkspaceButton>
            ) : <span />}
            {(editable || draftExists) && (
              <WorkspaceButton
                tone="primary"
                onClick={() => void continueToDraft()}
                // Save a rename that is being typed before the click takes focus.
                onMouseDown={() => (document.activeElement as HTMLElement | null)?.blur?.()}
                disabled={busy}
              >
                {generateDraft.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />}
                {editable ? DRAFT_ACTION_LABELS[shownAction] : "Open draft"}
              </WorkspaceButton>
            )}
          </div>
        </>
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
          void continueToDraft(true)
        }}
      />
      <ConfirmDialog
        open={regenOpen}
        onOpenChange={setRegenOpen}
        title="Regenerate outline?"
        description={
          draftExists
            ? "This rebuilds the outline from scratch. Any titles you renamed will be lost, and your current draft, including any edits to it, is deleted. You'll generate a new draft from the new outline."
            : "This rebuilds the outline from scratch. Any titles you renamed will be lost."
        }
        confirmLabel="Regenerate"
        cancelLabel="Keep current"
        variant="destructive"
        isLoading={generateOutline.isPending}
        onConfirm={async () => {
          setRegenOpen(false)
          await buildHeadings()
        }}
      />
    </section>
  )
}

/** Shown when there are no headings: no answers yet, no credits, or building failed. */
function HeadingsEmptyState({
  hasAnswers, creditsReason, buildFailed, onTryAgain,
}: {
  hasAnswers: boolean
  creditsReason: string | null | undefined
  buildFailed: boolean
  onTryAgain: () => void
}) {
  let title = "No answers yet"
  let text = "Answer at least one question before building the headings."
  if (hasAnswers && creditsReason) {
    title = "The headings can't be built yet"
    text = creditsReason
  } else if (buildFailed) {
    title = "Couldn't build the headings"
    text = "Something went wrong while building the headings. Please try again."
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
      <AlertTriangle className="mx-auto h-7 w-7 text-slate-300" />
      <p className="mt-3 text-sm font-bold text-[#1A1D2E]">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">{text}</p>
      {buildFailed && !creditsReason && (
        <WorkspaceButton tone="primary" className="mt-4" onClick={onTryAgain}>
          <RefreshCw className="h-3.5 w-3.5" /> Try again
        </WorkspaceButton>
      )}
    </div>
  )
}
