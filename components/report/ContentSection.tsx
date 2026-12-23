"use client"

import { EventTime } from "@/components/ui/event-time"
import { useAiCreditStatus, useAiStep } from "@/hooks/useAiStep"
import { AiCreditsReason } from "@/components/ai/AiCreditsReason"
import { useContext, useState } from "react"
import { useDropzone, type FileRejection } from "react-dropzone"
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Languages,
  Loader2,
  PenLine,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ProseHighlightContext, ProsePreview } from "@/components/ui/prose-preview"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { SectionBodyEditor } from "@/components/report/SectionBodyEditor"
import { SectionHeader } from "@/components/report/SectionDetail"
import { SectionUndo } from "@/components/report/UndoChangeButton"
import {
  isAssistedStatement,
  StatementSourcePicker,
  type DraftOptionState,
  type StatementSource,
} from "@/components/report/StatementSourcePicker"
import {
  useAttachUpload,
  useDraftAvailability,
  useDraftStatement,
  usePreviousManualSections,
  useRemoveAttachment,
  useSaveManualContent,
  useSectionTranslation,
  useSetExtractContent,
  useStartSectionTranslation,
  readError,
  type MutationError,
} from "@/hooks/useReportBuilder"
import { useAuth } from "@/contexts/AuthContext"
import { cn, formatFileSize } from "@/lib/utils"
import { documentsApi } from "@/lib/api/documents"
import { languageMismatchWarning } from "@/lib/lang"
import type { ContentLanguage, CycleReportSection } from "@/types"

// The two human-authored modes — `manual` (chairman/CEO/auditor statements) and
// `extract` (financial statements, notes, auditor's report) — share this one
// panel. Both accept EITHER input: drop a document and the backend returns its
// extracted text in `section.content`, or write the body by hand. Either one
// alone is enough to save; an attachment is never required.
//
// Either way the body is Markdown — the extractor emits it, and the PM edits it
// through the same pencil-and-preview editor the AI-written sections use
// (SectionBodyEditor), so there is one editing model across the report.
//
// PDF is excluded on purpose — these sections feed their text layer to the AI
// agent, and scanned PDFs extract poorly. Matches EXTRACT_TEXT_EXTENSIONS on
// the backend, which is the list that actually decides: anything missing here
// is simply unpickable, even though the server would have taken it.
const ACCEPT = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    ".docx",
  ],
  "application/msword": [".doc"],
  "text/plain": [".txt"],
}

// What an assisted statement's panel is showing. "auto" means "whatever the
// section's own state implies" — the choice of sources while it is empty, the
// content once it has some. The other two are the PM overriding that for this
// visit: they asked to see the choices again, or picked writing before there is
// anything to write over.
type PanelView = "auto" | "picker" | "editor"

export function ContentSection({
  section,
  cycleId,
  contentLanguage = "english",
  isRtl = false,
  batchMode = false,
}: {
  section: CycleReportSection
  cycleId: string
  contentLanguage?: ContentLanguage
  isRtl?: boolean
  /** Built in batches: the statement was drafted on the Batch 1 screen. */
  batchMode?: boolean
}) {
  const sectionCode = section.section_code
  const attachment = section.attachment
  const saved = section.content ?? ""
  // Both content routes behave identically now, but each mode keeps writing to
  // its own existing endpoint — so pick by mode, not by what's on screen.
  const isExtract = section.mode === "extract"
  // The chairman's statement and the CEO's review. Same `manual` mode and same
  // panel as the other five, but they are the only two the app offers to draft,
  // so they get a choice of source in front of the empty box.
  // Not in a batch-mode cycle: the Batch 1 screen drafts them, and the
  // Builder's draft needs a plan and department answers that don't exist yet
  // (user decision, 2026-12-09). They are edited or uploaded like the others.
  // The backend decides (assisted_statement): it also covers another leader's
  // message the AI found, e.g. CFO's Review. The fixed codes are only the
  // fallback for a response without the field.
  const assisted = (section.assisted_statement ?? isAssistedStatement(sectionCode)) && !batchMode
  // The three sections the Batch 1 screen offers "Draft it for me" on: their
  // text came from the AI there, so "written by you" would be wrong.
  // Also once a later batch updated them with department data (they then have
  // feeders): "written by you" was wrong there (bug 2026-12-10).
  const aiDraftable = section.drafted_for_you === true
  const batchNo = section.batch_no ?? 0
  const updatedInLaterBatch = batchMode && aiDraftable && batchNo > 1 && (section.feeders ?? []).length > 0
  // base_source is set only when the AI drafted it: a "Document later" section
  // (Batch 1 "Choose source") has none and gets the normal "written by you" note.
  const draftedInBatchOne =
    (batchMode && aiDraftable && batchNo === 1 && !!section.base_source) || updatedInLaterBatch
  // Batch 1 drafts start from last year's text (user decision 2026-12-14).
  // Figures it kept because this year had no new value are flagged until the
  // PM changes them or a later batch brings this year's value.
  const carriedOver = section.carried_over_figures ?? []
  const dropped = section.dropped_figures ?? []
  const [baseOpen, setBaseOpen] = useState(false)
  const outerHighlight = useContext(ProseHighlightContext)
  const highlight = withFigures(outerHighlight, carriedOver)

  // Same editing model as the AI-written sections: the body is read-only
  // Markdown until the pencil swaps a textarea over its source.
  const [editing, setEditing] = useState(false)
  // Text the editor opens on when it is NOT the server's — today only the
  // previous-cycle pre-fill. Non-null exactly while that unconfirmed text is on
  // screen, which is what the pre-fill notice keys off too.
  const [seed, setSeed] = useState<string | null>(null)
  // Language check for uploads: the dropped file's language is checked BEFORE
  // uploading, so a file in the other language is only sent as a translation.
  const [checkingLang, setCheckingLang] = useState(false)
  // The file being uploaded, kept until it is read so the progress card can
  // name it and "Try again" can resend it. Null when nothing is in flight.
  const [uploadingFile, setUploadingFile] = useState<File | null>(null)
  const [uploadFailed, setUploadFailed] = useState(false)
  // True while the file on the progress card is uploaded FOR translation: its
  // text is not extracted, so the card must not say "Extracting the text".
  const [uploadIsForTranslation, setUploadIsForTranslation] = useState(false)
  // A file in the other language (English on an Arabic cycle, or Arabic on an
  // English one), waiting for the PM to agree
  // to an AI translation. Null when no consent popup is open.
  const [consentFile, setConsentFile] = useState<File | null>(null)

  // The company's previous manual content, used to pre-fill empty sections.
  // companyId comes from the authenticated user (/auth/me) — a PM is scoped to
  // their own company. Extract sections have no prior-cycle equivalent, so pass
  // no company id for them: the hook call stays unconditional and the query
  // no-ops (it's `enabled: !!companyId`).
  const { user } = useAuth()
  const { data: previous, isLoading: previousLoading } =
    usePreviousManualSections(
      // Extract sections have no prior-cycle equivalent, and the assisted two
      // put a choice of sources in front of the box instead — seeding the
      // editor behind that choice would put words in the section nobody asked
      // for. Passing no company id no-ops the query (`enabled: !!companyId`).
      isExtract || assisted ? undefined : user?.company_id,
      contentLanguage,
    )
  const prevSection = previous?.sections.find(
    (s) => s.section_code === sectionCode,
  )
  // Only suggest a pre-fill when there's prior content AND nothing is saved yet.
  const suggestion =
    !assisted && !saved.trim() && prevSection?.has_data && prevSection.content
      ? prevSection
      : null

  // Close the editor whenever the server's content moves underneath it — an
  // upload's extraction, a Remove, or our own save's echo. Whatever
  // is in the textarea was written against text that no longer exists, and an
  // extraction in particular must never be overwritten by a draft that predates
  // it. React's "store previous value" pattern, not an effect.
  const [prevSaved, setPrevSaved] = useState(saved)
  if (prevSaved !== saved) {
    setPrevSaved(saved)
    setEditing(false)
    setSeed(null)
  }

  // Pre-fill an empty section from the company's previous content. Runs once
  // per section (guarded by seededFor) and only while nothing is saved and the
  // editor is closed, so it never lands on top of typing or saved content.
  //
  // With a pencil there is no draft to seed, so the pre-fill OPENS the editor
  // with its text already in it. The PM reads it and saves it — or cancels it —
  // rather than finding it saved behind their back. Pre-fill, not auto-save:
  // this never writes to the server on its own.
  const [seededFor, setSeededFor] = useState<string | null>(null)
  if (suggestion && seededFor !== sectionCode && !editing && !saved.trim()) {
    setSeededFor(sectionCode)
    setSeed(suggestion.content ?? "")
    setEditing(true)
  }

  const upload = useAttachUpload(cycleId)
  const saveExtract = useSetExtractContent(cycleId)
  const saveManual = useSaveManualContent(cycleId)
  const save = isExtract ? saveExtract : saveManual
  const remove = useRemoveAttachment(cycleId)
  const drafter = useDraftStatement(cycleId)
  // The statement is a section: drafting it is "Write a section".
  const draftCredits = useAiStep("annual.section")
  // Checked before the consent popup: out of AI credit, the file must not be
  // uploaded at all, or it would sit attached with no translation and no text.
  const translateCredits = useAiStep("annual.translate")
  // Spark staff and on-premises installs are never charged, so the popup only
  // mentions AI credit when credits apply to this company.
  const creditsApply = useAiCreditStatus().data?.applies === true

  // --- translating an upload in the other language ----------------------
  // Both ways: English -> Arabic on an Arabic cycle, Arabic -> English on an
  // English one. The target is always the cycle's language.
  const targetName = contentLanguage === "arabic" ? "Arabic" : "English"
  const sourceName = contentLanguage === "arabic" ? "English" : "Arabic"
  // The state lives on the server (the job row), so the progress note and the
  // "translated by AI" banner survive a reload. Only asked for when there is a
  // file that could have been translated.
  const translation = useSectionTranslation(
    cycleId,
    sectionCode,
    !!attachment,
  )
  const startTranslation = useStartSectionTranslation(cycleId)
  // Only a state about the file attached NOW counts. A cached answer about a
  // removed or replaced file is stale until the refetch lands.
  const attachedId = attachment?.document_id ?? null
  const stateIsCurrent =
    attachedId !== null && translation.data?.document_id === attachedId
  const translationStatus = stateIsCurrent
    ? (translation.data?.status ?? "none")
    : "none"
  const translating =
    translationStatus === "running" || startTranslation.isPending
  // A run that failed, or a start the server refused (no run was made, e.g.
  // out of AI credit) — either way the file is attached with no translation yet.
  const startRefused =
    startTranslation.isError &&
    attachedId !== null &&
    startTranslation.variables?.documentId === attachedId &&
    translationStatus === "none"
  const translationFailed =
    !translating &&
    (translationStatus === "failed" ||
      translationStatus === "timeout" ||
      startRefused)
  const translationError =
    (stateIsCurrent ? translation.data?.error : null) ??
    (startRefused
      ? readError(startTranslation.error as MutationError, "")
      : "") ??
    ""
  const translated = !translating && translationStatus === "completed"

  // --- the assisted statements' choice of source -------------------------
  // All of this is inert on the other five manual sections and on every extract
  // section: `assisted` gates the query, the pane and the picker alike.

  const [view, setView] = useState<PanelView>("auto")
  // True while the text in the editor came from the drafting endpoint rather
  // than from the person. Drives the "this is a draft" attribution, and is
  // deliberately session-only: the backend stores no provenance, so claiming it
  // after a reload would be an invention.
  const [drafted, setDrafted] = useState(false)
  // What the draft on screen took from the company's last statement: the
  // subheadings it mirrored, and which of those had no material behind them.
  // Session-only and cleared whenever the draft is — both describe THIS draft,
  // and keeping either past one would caption the wrong text.
  const [mirroredHeadings, setMirroredHeadings] = useState<string[]>([])
  const [thinHeadings, setThinHeadings] = useState<string[]>([])
  const [confirmSource, setConfirmSource] = useState<StatementSource | null>(null)

  const hasDoc = !!attachment
  // Anything a source switch would overwrite: what's saved, and any unconfirmed
  // text sitting in an open editor.
  const hasText = !!saved.trim() || seed !== null

  // Which pane the body shows. Everything that is not an assisted statement has
  // only ever had one.
  const pane: "picker" | "editor" = !assisted
    ? "editor"
    : view === "auto"
      ? hasDoc || saved.trim()
        ? "editor"
        : "picker"
      : view

  // Can this statement be drafted at all? Asked once the picker is actually on
  // screen, and only for the two assisted codes — never on a plain manual
  // section, and never merely because this panel mounted. Cached per section,
  // so moving between the picker and the editor doesn't re-ask.
  const availability = useDraftAvailability(
    cycleId,
    sectionCode,
    assisted && pane === "picker",
  )

  // Unknown until it answers, and the picker holds its cards until then rather
  // than show a suggestion it may have to take away.
  //
  // A FAILED check reads as available: a network blip must not silently remove
  // a feature, and the draft endpoint refuses gracefully anyway, so the cost of
  // being wrong in that direction is one explained refusal.
  const draftOption: DraftOptionState = availability.isError
    ? "available"
    : availability.data
      ? availability.data.available
        ? "available"
        : "unavailable"
      : "checking"

  // The editor offers the same suggestion from its own button. Withdraw it only
  // on a definite "no" we already hold — if the check never ran (the PM landed
  // in the editor because the section already had content), leave the button
  // alone and let the refusal path cover it. Nothing here fetches.
  const draftUnavailable = availability.data?.available === false

  // The drafting endpoint saves nothing, so its answer is read straight off the
  // mutation. "Not enough material yet" is a legitimate answer, so it gets an
  // explanation rather than the failure treatment.
  const draftError = drafter.error as
    | { message?: string; status?: number }
    | null
  // If the backend states the refusal as a status rather than an empty 200, it
  // will be a 409/422 — show its sentence, not a red failure.
  const refusedForMaterial =
    !!draftError && (draftError.status === 409 || draftError.status === 422)
  const noMaterial =
    (!!drafter.data && !drafter.data.content) || refusedForMaterial
  const noMaterialReason = refusedForMaterial
    ? draftError?.message
    : drafter.data?.reason
  const draftFailed = !!draftError && !refusedForMaterial

  const runDraft = () => {
    drafter.mutate(
      { sectionCode },
      {
        onSuccess: (result) => {
          // No content is the "not enough material" answer — leave the panel
          // where it is and let the explanation render.
          if (!result.content) return
          // A draft is unconfirmed text, so it arrives the same way a pre-fill
          // does: in an OPEN editor, as a seed measured against the server's
          // own content. Nothing reaches the section until the PM saves.
          setSeed(result.content)
          setDrafted(true)
          setMirroredHeadings(result.mirroredHeadings)
          setThinHeadings(result.thinHeadings)
          setEditing(true)
          setView("editor")
        },
      },
    )
  }

  // Which picks would destroy something that is already there.
  const isDestructive = (source: StatementSource): boolean => {
    // Saving typed text deletes the uploaded file (one source at a time).
    if (source === "write") return hasDoc
    // Uploading clears the section's text.
    if (source === "upload") return hasText
    // A fresh draft replaces whichever source is in place.
    return hasText || hasDoc
  }

  const chooseSource = (source: StatementSource) => {
    if (isDestructive(source)) {
      setConfirmSource(source)
      return
    }
    applySource(source)
  }

  const applySource = (source: StatementSource) => {
    setConfirmSource(null)
    if (source === "draft") {
      runDraft()
      return
    }
    // Anything else is a fresh start: clear a stale "not enough material" or
    // failure notice so it doesn't hang over the lane the PM just picked.
    drafter.reset()
    if (source === "write") {
      setDrafted(false)
      setMirroredHeadings([])
      setThinHeadings([])
      setSeed(null)
      setEditing(true)
      setView("editor")
      return
    }
    dz.open()
  }

  const uploading = upload.isPending || checkingLang
  // Anything in flight that the source picker's cards must not be pressed
  // through. The editor has its own narrower guard inside ContentBody.
  const busy =
    uploading ||
    translating ||
    save.isPending ||
    remove.isPending ||
    drafter.isPending

  // While the previous-content query is in flight for an empty section, show an
  // interactive loader so the PM knows a pre-fill might be arriving (and
  // doesn't start writing into what's about to open). Only relevant when
  // nothing is saved and the editor is closed — a populated section never
  // auto-seeds, and an already-open editor blocks the seed, so in both cases
  // there's nothing to wait for.
  const prefilling = previousLoading && !saved.trim() && !editing

  // The server normalises heading depth on save — a `#` or `##` the PM types is
  // stored as `###` — so the preview must end up rendering the echo the hook
  // patched into the cache, never the local draft. Closing the editor here does
  // exactly that; `saved` is already the server's text by the time we return.
  const handleSave = async (next: string) => {
    try {
      // An AI statement draft is not the PM's typing: its figures must still
      // trace to a source, so they are not marked as PM-entered.
      await save.mutateAsync({ sectionCode, content: next, typedByPm: !drafted })
      setSeed(null)
      setEditing(false)
    } catch {
      // The hook owns the message and the cache. Staying in the editor keeps
      // the typed text on screen so the PM can retry rather than retype.
    }
  }

  const onDrop = async (accepted: File[], rejections: FileRejection[]) => {
    if (rejections.length > 0) {
      toast.error("Unsupported file type. Use a Word document or a .txt file.")
      return
    }
    const file = accepted[0]
    if (!file) return
    await startUpload(file)
  }

  // Check the language, then upload and extract. Shared by a new file and the
  // progress card's "Try again", so a retry runs the exact same steps.
  const startUpload = async (file: File) => {
    setUploadingFile(file)
    setUploadFailed(false)
    setUploadIsForTranslation(false)
    // Check the language first: a file in the cycle's language uploads as
    // always; any other file is only taken in as a translation the PM agrees to.
    setCheckingLang(true)
    try {
      const res = await documentsApi.checkLanguage(file, contentLanguage)
      if (!res.matches) {
        // Not in the cycle's language, so ask before translating it. This
        // includes a MIXED file (say Arabic with English tables and names):
        // the check calls it "ambiguous" rather than "arabic", but still says
        // "not English", and the translator handles a mix — text already in
        // the target language stays as it is. (An empty or unreadable file is
        // never a mismatch, so it never gets here.) The popup takes over;
        // nothing is in flight.
        setUploadingFile(null)
        if (translateCredits.blocked) {
          toast.error(
            `"${file.name}" needs an AI translation into ${targetName}, so it was not uploaded. ${translateCredits.reason ?? ""}`.trim(),
          )
          return
        }
        setConsentFile(file)
        return
      }
    } catch {
      // Fail open — let the upload proceed; the backend still extracts.
    } finally {
      setCheckingLang(false)
    }
    // The extraction is about to replace the body wholesale, so stop editing the
    // version it replaces. (Clicking the dropzone blurred the textarea first,
    // which already committed anything the PM had typed.)
    setEditing(false)
    setSeed(null)
    upload.mutate(
      { sectionCode, file },
      {
        onSuccess: () => {
          // The upload replaces the section's text server-side, so the text is
          // no longer a draft of ours and the panel goes back to showing
          // whatever the section itself now says.
          setDrafted(false)
          setMirroredHeadings([])
          setThinHeadings([])
          setView("auto")
          setUploadingFile(null)
        },
        // Keep the file so the card can offer "Try again" with it.
        onError: () => setUploadFailed(true),
      },
    )
  }

  // The PM agreed: attach the file WITHOUT its text, then translate it in the
  // background. The translation replaces the section's text when it is done;
  // the progress note and the banner come from useSectionTranslation.
  const startTranslatedUpload = (file: File) => {
    setConsentFile(null)
    setUploadingFile(file)
    setUploadFailed(false)
    setUploadIsForTranslation(true)
    setEditing(false)
    setSeed(null)
    upload.mutate(
      { sectionCode, file, translate: true },
      {
        onSuccess: (section) => {
          setDrafted(false)
          setMirroredHeadings([])
          setThinHeadings([])
          setView("auto")
          setUploadingFile(null)
          startTranslation.mutate({
            sectionCode,
            documentId: section.attachment?.document_id,
          })
        },
        onError: () => setUploadFailed(true),
      },
    )
  }

  // One shared dropzone — `open()` powers the Replace button without a second
  // hidden input.
  const dz = useDropzone({
    onDrop,
    accept: ACCEPT,
    multiple: false,
    disabled: upload.isPending || checkingLang || translating,
    // The Upload button is the click target now, so the panel never steals a
    // click — it only accepts a dropped file.
    noClick: true,
    noKeyboard: true,
  })

  // The drafting attempt's state. Rendered above whichever pane is showing,
  // because a draft can be asked for from the picker AND from the editor's own
  // button, and the answer belongs next to the thing that asked for it.
  const draftNotices = assisted ? (
    <>
      {drafter.isPending && (
        <div className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <span>Drafting from this year&apos;s approved material…</span>
        </div>
      )}
      {/* Not an error: a cycle whose departments have not reported yet is where
          every cycle starts. The server's own sentence says what is missing. */}
      {!drafter.isPending && noMaterial && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {noMaterialReason ??
              "There isn't enough approved material to draft this yet."}
          </span>
        </div>
      )}
      {!drafter.isPending && draftFailed && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span className="flex-1">
            {draftError?.message ?? "Couldn't draft this section."}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={runDraft}
            className="h-7 px-2 text-xs"
          >
            Try again
          </Button>
        </div>
      )}
    </>
  ) : null

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <SectionHeader section={section} isRtl={isRtl} />
      {/* `relative` keeps the dropzone's hidden inputs (absolutely positioned)
          inside this panel. Without it they are placed against the whole page,
          at the foot of a long document, and the browser page itself grows
          that tall and scrolls. */}
      <div className="relative flex-1 overflow-y-auto">
        <div
          {...dz.getRootProps()}
          className={cn(
            // Full width, matching GenerateSection. These panels sit side by
            // side in the same rail and a PM clicks between them, so the column
            // must not resize underneath them. A reading measure would be right
            // for a finished report and is wrong here: this is where Markdown
            // gets written, and the extract sections are full of pipe tables.
            "w-full px-8 py-6 space-y-5",
            dz.isDragActive &&
              "rounded-2xl outline-dashed outline-2 outline-offset-4 outline-indigo-300",
          )}
        >
          {uploadingFile && (uploading || uploadFailed) ? (
            // Replaces whichever pane was showing: until the file is read
            // there is nothing to choose or edit, and the PM needs to see that
            // something is happening.
            <UploadProgressCard
              fileName={uploadingFile.name}
              checkingLanguage={checkingLang}
              forTranslation={uploadIsForTranslation}
              targetName={targetName}
              failed={uploadFailed}
              onRetry={() =>
                uploadIsForTranslation
                  ? startTranslatedUpload(uploadingFile)
                  : startUpload(uploadingFile)
              }
              onCancel={() => {
                setUploadingFile(null)
                setUploadFailed(false)
                setUploadIsForTranslation(false)
              }}
            />
          ) : assisted && pane === "picker" ? (
            // The front door for the two statements the app offers to draft.
            // It replaces the body rather than sitting above it: the question
            // is which source fills this section, and an empty box underneath
            // would answer it before the PM did.
            <>
              {draftNotices}
              <StatementSourcePicker
                hasExisting={hasText || hasDoc}
                drafting={drafter.isPending}
                busy={busy}
                draftBlockedReason={draftCredits.reason}
                draftOption={draftOption}
                onChoose={chooseSource}
                onKeep={() => setView("auto")}
              />
            </>
          ) : (
            <>
              {draftNotices}

              {/* An upload being translated into the cycle's language. Editing
                  waits: the translation replaces this section's text when done. */}
              {translating && (
                <div className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>
                    {translation.data?.stage === "brief"
                      ? `Preparing the translation into ${targetName}…`
                      : `Translating the document into ${targetName}…`}{" "}
                    Long documents can take a few minutes. You can work on other
                    sections meanwhile.
                  </span>
                </div>
              )}

              {translationFailed && (
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="flex-1">
                    {translationError ||
                      `The translation into ${targetName} didn't finish, so this section's text was not changed.`}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      startTranslation.mutate({
                        sectionCode,
                        documentId: attachedId ?? undefined,
                      })
                    }
                    className="h-7 px-2 text-xs"
                  >
                    Try again
                  </Button>
                </div>
              )}

              {/* Permanent while the file it came from stays attached:
                  the PM, and anyone after them, must know this text is a
                  machine translation and not the company's own words. */}
              {translated && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800"
                >
                  <Languages className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="min-w-0">
                    <span className="font-semibold">Translated by AI.</span>{" "}
                    This section&apos;s text was translated into {targetName} by
                    AI from the uploaded file{" "}
                    <span className="font-medium break-all" dir="auto">
                      {translation.data?.filename ?? attachment?.filename}
                    </span>
                    . AI can get names, figures and financial terms wrong, so
                    check them against that file before the report is final.
                  </span>
                </div>
              )}

              {/* Attribution. A drafted statement is a starting point for the
                  person who signs it, and saying so is the difference between a
                  suggestion and a claim about their own words. */}
              {assisted && drafted && seed !== null && (
                <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                  <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Drafted from this year&apos;s approved material
                    {mirroredHeadings.length > 0
                      ? ", following the structure of your last statement"
                      : ""}
                    . Read it, change it, and save it when it reads like you.
                  </span>
                </div>
              )}

              {/* Which carried-over subheadings had nothing behind them. Not an
                  error and not a toast: the heading was still written, and what
                  to do about it — chase the department, or cut the heading — is
                  the PM's call, not ours. */}
              {assisted && drafted && seed !== null && thinHeadings.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    No approved material covered{" "}
                    <span className="font-medium">
                      {thinHeadings.join(", ")}
                    </span>
                    . {thinHeadings.length > 1 ? "Those sections are" : "That section is"}{" "}
                    thin — chase the department, or delete the heading.
                  </span>
                </div>
              )}

              {draftedInBatchOne && (
                <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                  <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    {updatedInLaterBatch
                      ? `Written by the AI and updated with department data in Batch ${batchNo}. Edit it, or upload a document to replace it.`
                      : "Drafted by the AI in Batch 1. Edit it, or upload a document to replace it."}
                    {section.base_text && (
                      <>
                        {" "}
                        {baseTextOrigin(section)}{" "}
                        <button
                          type="button"
                          className="font-medium underline hover:text-indigo-900"
                          onClick={() => setBaseOpen(true)}
                        >
                          {section.base_source === "company_description"
                            ? "View the company description"
                            : "View last year's text"}
                        </button>
                      </>
                    )}
                  </span>
                </div>
              )}

              {draftedInBatchOne && section.base_text && (
                <Dialog open={baseOpen} onOpenChange={setBaseOpen}>
                  <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                      <DialogTitle><bdi>{section.title}</bdi>: the text the AI started from</DialogTitle>
                    </DialogHeader>
                    <ProsePreview content={section.base_text} />
                  </DialogContent>
                </Dialog>
              )}

              {draftedInBatchOne && (carriedOver.length > 0 || dropped.length > 0) && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="space-y-1">
                    {carriedOver.length > 0 && (
                      <span className="block">
                        {carriedOver.length === 1
                          ? "1 figure is kept from last year: "
                          : `${carriedOver.length} figures are kept from last year: `}
                        <span className="font-medium">{carriedOver.join(", ")}</span>. This year&apos;s
                        material has no new value yet. Check {carriedOver.length === 1 ? "it" : "them"}, or
                        update this section in a later batch with the department that reports{" "}
                        {carriedOver.length === 1 ? "it" : "them"}.
                      </span>
                    )}
                    {dropped.length > 0 && (
                      <span className="block">
                        {dropped.length === 1
                          ? "1 figure from last year is missing from this draft: "
                          : `${dropped.length} figures from last year are missing from this draft: `}
                        <span className="font-medium">{dropped.join(", ")}</span>. Add{" "}
                        {dropped.length === 1 ? "it" : "them"} back, or confirm{" "}
                        {dropped.length === 1 ? "it no longer applies" : "they no longer apply"}.
                      </span>
                    )}
                  </span>
                </div>
              )}

              {!isExtract && !assisted && !draftedInBatchOne && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                  <PenLine className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    This section is written by you, not by AI. Upload a
                    document to pull its text in, or write it yourself.
                  </span>
                </div>
              )}

              {/* Pre-fill loader: the previous-content query is still running
                  for an empty section, so a suggestion may be about to open the
                  editor with last year's text in it. Surface it so the PM waits
                  instead of starting on something that's about to be replaced. */}
              {prefilling && (
                <div className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>Checking for previous content to pre-fill…</span>
                </div>
              )}

              {/* Pre-fill notice: shown while the editor holds unsaved suggested
                  content seeded from the company's prior data. The copy depends
                  on where that content came from — branch on `source`. */}
              {suggestion && seed !== null && (
                <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                  <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    {suggestion.source === "previous_cycle" ? (
                      <>
                        Pre-filled from
                        {suggestion.fiscal_year
                          ? ` FY${suggestion.fiscal_year}`
                          : " a previous cycle"}
                        . Review and edit before saving.
                      </>
                    ) : suggestion.source === "previous_report" ? (
                      <>
                        Pre-filled from the uploaded
                        {suggestion.fiscal_year ? ` FY${suggestion.fiscal_year}` : ""} annual
                        report. Review and edit before saving.
                      </>
                    ) : (
                      <>
                        Seeded from the company profile — please review and
                        rewrite before saving.
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Upload lane. Always on screen, attachment or not — it's one of
                  two independent ways to fill the section, never a gate in
                  front of the editor below. */}
              <div className="space-y-2.5">
                {attachment ? (
                  <FileCard
                    attachment={attachment}
                    right={
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={dz.open}
                          disabled={upload.isPending || remove.isPending || translating}
                          className="h-8 px-2.5 text-xs"
                          title="Replace document — the new file's text replaces this section's text"
                        >
                          {upload.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <>
                              <RefreshCw className="h-3.5 w-3.5 mr-1" />
                              Replace
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => remove.mutate({ sectionCode })}
                          disabled={upload.isPending || remove.isPending || translating}
                          className="h-8 px-2.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          {remove.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <>
                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                              Remove
                            </>
                          )}
                        </Button>
                      </div>
                    }
                  />
                ) : null}
              </div>


              {/* Writing lane. Always on screen too — a PM who never uploads
                  can write the section here. */}
              <ProseHighlightContext.Provider value={highlight}>
                <ContentBody
                  undoSlot={<SectionUndo cycleId={cycleId} sectionCode={sectionCode} disabled={busy} />}
                  uploadSlot={
                    attachment ? null : (
                      <UploadButton dz={dz} uploading={uploading} />
                    )
                  }
                  // The same two offers as the picker, for a PM who is already in
                  // the editor. The draft button is withdrawn on a definite "no"
                  // we already hold, so picking "write it myself" never lands
                  // them in front of a feature they were not offered.
                  assistedSlot={
                    assisted ? (
                      <>
                        {!draftUnavailable && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => chooseSource("draft")}
                            disabled={busy || draftCredits.blocked}
                            title={draftCredits.reason ?? undefined}
                            className="h-8 gap-1.5 border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                          >
                            {drafter.isPending ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            {drafted ? "Draft again" : "Draft it for me"}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setView("picker")}
                          disabled={busy}
                          className="h-8 px-2.5 text-xs text-slate-500 hover:text-slate-900"
                        >
                          Change source
                        </Button>
                      </>
                    ) : null
                  }
                  saved={saved}
                  seed={seed}
                  editing={editing}
                  // The document produced nothing usable — say so instead of
                  // leaving an unexplained empty box.
                  // Not while a translation is on its way in or has just failed:
                  // those have their own notice above.
                  extractedEmpty={
                    !!attachment &&
                    saved.trim() === "" &&
                    !translating &&
                    !translationFailed
                  }
                  // No pencil while the body is about to change under it — the
                  // pre-fill query may still open the editor itself, and an
                  // extraction is on its way in.
                  prefilling={prefilling}
                  uploading={uploading || translating}
                  saving={save.isPending}
                  contentLanguage={contentLanguage}
                  isRtl={isRtl}
                  onEdit={() => setEditing(true)}
                  onSave={handleSave}
                  onCancel={() => {
                    setSeed(null)
                    setEditing(false)
                  }}
                />
              </ProseHighlightContext.Provider>
            </>
          )}

          {/* The ONE file input every upload control opens with dz.open():
              Upload, Replace, and the statement picker's "Choose a file" /
              "Upload anyway". Always mounted — it used to exist only beside
              the editor or once a file was attached, so on the statement
              picker dz.open() had no input and the click did nothing.
              `hidden`, not `sr-only`: sr-only is position:absolute with no
              positioned ancestor here, so it landed below the panel and gave
              the whole page an outer scrollbar. dz.open() clicks the input
              directly, which works on a display:none input. */}
          <div className="hidden">
            <input {...dz.getInputProps()} />
          </div>
        </div>
      </div>

      {/* Consent before any AI translation: a file in the other language is
          translated only when the PM agrees here. */}
      <ConfirmDialog
        open={consentFile !== null}
        onOpenChange={(open) => !open && setConsentFile(null)}
        title={`Translate this document into ${targetName}?`}
        description={`"${consentFile?.name ?? ""}" has ${sourceName} text in it, but this report is in ${targetName}. If you continue, the file is uploaded and its text is translated into ${targetName} by AI${saved.trim() ? ", replacing the text in this section now" : ""}. ${creditsApply ? "It uses AI credit and" : "It"} can take a few minutes. The section will show that it was translated by AI.`}
        confirmLabel="Upload and translate"
        variant="default"
        onConfirm={() => {
          if (consentFile) startTranslatedUpload(consentFile)
        }}
      >
        {/* Its own box, in red, so the risk is read and not skimmed past
            inside a paragraph. */}
        <div
          role="note"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            AI can make mistakes
          </p>
          <p className="mt-1.5">
            Check these against the file before the report is final:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>Names of people, places and products</li>
            <li>Figures, dates and periods</li>
            <li>Financial and company-specific terms</li>
          </ul>
        </div>
      </ConfirmDialog>

      {/* A source switch is destructive — it replaces text or deletes the
          uploaded document — so it is confirmed, and the confirmation names
          what goes rather than asking in the abstract. */}
      <ConfirmDialog
        open={confirmSource !== null}
        onOpenChange={(open) => !open && setConfirmSource(null)}
        title={
          confirmSource === "upload"
            ? "Replace this section's text?"
            : confirmSource === "write"
              ? "Remove the uploaded document?"
              : "Replace what's here with a new draft?"
        }
        description={
          confirmSource === "upload"
            ? "Uploading a document replaces the text currently in this section."
            : confirmSource === "write"
              ? "This section holds one source at a time, so writing it yourself removes the document you uploaded."
              : "A fresh draft replaces the content this section currently has. You'll be able to edit it before saving."
        }
        confirmLabel={
          confirmSource === "upload"
            ? "Upload anyway"
            : confirmSource === "write"
              ? "Write it myself"
              : "Draft it again"
        }
        variant="destructive"
        isLoading={drafter.isPending}
        onConfirm={() => {
          if (confirmSource) applySource(confirmSource)
        }}
      />
    </div>
  )
}

function ContentBody({
  saved,
  seed,
  editing,
  extractedEmpty,
  prefilling,
  uploading,
  saving,
  onEdit,
  onSave,
  onCancel,
  contentLanguage,
  isRtl,
  uploadSlot,
  assistedSlot,
  undoSlot,
}: {
  saved: string
  seed: string | null
  editing: boolean
  extractedEmpty: boolean
  prefilling: boolean
  uploading: boolean
  saving: boolean
  onEdit: () => void
  onSave: (content: string) => void
  onCancel: () => void
  contentLanguage: ContentLanguage
  isRtl?: boolean
  /** The Upload button, rendered in the toolbar beside Edit. */
  uploadSlot?: React.ReactNode
  /** Draft / change-source controls — only the two assisted statements. */
  assistedSlot?: React.ReactNode
  /** Undo the last change since the validation, beside Saved. */
  undoSlot?: React.ReactNode
}) {
  const busy = saving || uploading

  return (
    <div className="space-y-2">
      {/* One toolbar for the whole section: what state it's in on the left,
          both ways to fill it on the right. The upload used to be a separate
          hero block above; it belongs beside Edit, because they are two routes
          to the same box rather than two stages. */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">
          {editing ? "Editing the source text" : "Section content"}
        </p>
        {!editing && (
          <div className="flex items-center gap-2">
            {saved.trim() ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                <CheckCircle2 className="h-3 w-3" />
                Saved
              </span>
            ) : null}
            {undoSlot}
            {assistedSlot}
            {uploadSlot}
            <Button
              variant="outline"
              size="sm"
              onClick={onEdit}
              disabled={busy || prefilling}
              className="h-8 gap-1.5 border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <Pencil className="h-3.5 w-3.5" />
              {saved.trim() ? "Edit" : "Write"}
            </Button>
          </div>
        )}
      </div>

      {extractedEmpty && !editing && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            No content extracted from the document — use the pencil to enter it
            manually.
          </span>
        </div>
      )}

      {/* Same box in both states, so the text doesn't jump between the rendered
          preview and its Markdown source. Uploads arrive as Markdown too now
          (### headings, - lists, **bold**), which is exactly why the default is
          the preview and not the raw text. */}
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className={cn(
          // Tall by default. This is the work surface — a PM reads and rewrites
          // a section many times over and uploads to it once, so it gets the
          // height, and an empty one is an invitation rather than a stub.
          "flex min-h-[24rem] w-full flex-col rounded-xl border border-slate-200 bg-white p-8",
          isRtl && "text-right",
        )}
      >
        {editing ? (
          <SectionBodyEditor
            // A pre-fill opens on text the server does not hold: show it, but
            // measure "changed" against the server's own (empty) content so
            // Save works even if the PM accepts it word for word.
            value={seed ?? saved}
            baseline={saved}
            autoFocus={seed === null}
            saving={saving}
            isRtl={!!isRtl}
            placeholder={
              "Write the content for this section, or upload a document above…"
            }
            // Content must be in the cycle's language (warn + block Save), like
            // the dept answer box and the kickoff brief.
            warn={(text) => languageMismatchWarning(text, contentLanguage)}
            onSave={onSave}
            onCancel={onCancel}
          />
        ) : saved.trim() ? (
          <ProsePreview content={saved} />
        ) : (
          // An empty screen is an invitation to act, so it carries the action
          // rather than describing where to find it. The old copy had to teach
          // the control — "use the pencil" — which is the tell that the control
          // was in the wrong place.
          <button
            type="button"
            onClick={onEdit}
            disabled={busy || prefilling}
            className="group flex flex-1 flex-col items-center justify-center gap-3 rounded-lg text-center transition-colors hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:pointer-events-none disabled:opacity-60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 transition-colors group-hover:border-indigo-200 group-hover:text-indigo-500">
              <PenLine className="h-5 w-5" />
            </span>
            <span className="text-sm font-medium text-slate-700">
              Write this section
            </span>
            <span className="max-w-xs text-xs leading-relaxed text-slate-400">
              Or upload a Word or text document and we&apos;ll pull its text in here for
              you to edit.
            </span>
          </button>
        )}
      </div>

    </div>
  )
}

// Shown in place of the panel while an uploaded file is checked and read, and
// if reading it fails. Three steps so the PM can see it moving, not one vague
// spinner: the language check, the extraction, and "ready".
function UploadProgressCard({
  fileName,
  checkingLanguage,
  forTranslation,
  targetName,
  failed,
  onRetry,
  onCancel,
}: {
  fileName: string
  checkingLanguage: boolean
  // Uploaded to be translated: nothing is extracted here, the translation
  // starts once the upload is done.
  forTranslation: boolean
  targetName: string
  failed: boolean
  onRetry: () => void
  onCancel: () => void
}) {
  if (failed) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-6 py-12 text-center">
        <AlertCircle className="h-8 w-8 text-amber-600" />
        <p className="text-base font-semibold text-slate-900">
          {forTranslation ? (
            <>Couldn&apos;t upload &ldquo;{fileName}&rdquo;</>
          ) : (
            <>Couldn&apos;t read &ldquo;{fileName}&rdquo;</>
          )}
        </p>
        <p className="max-w-md text-sm text-slate-600">
          {forTranslation
            ? "The upload failed, so nothing was translated and this section's text was not changed. Try again, or pick a different file."
            : "The upload or the text extraction failed. Try again, or pick a different file."}
        </p>
        <div className="mt-2 flex gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={onRetry} className="bg-indigo-600 text-white hover:bg-indigo-700">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Try again
          </Button>
        </div>
      </div>
    )
  }

  const steps = forTranslation
    ? [
        { label: "Checking the document's language", state: "done" },
        { label: "Uploading the file", state: "active" },
        { label: `Translating into ${targetName}`, state: "waiting" },
      ]
    : [
        { label: "Checking the document's language", state: checkingLanguage ? "active" : "done" },
        { label: "Extracting the text", state: checkingLanguage ? "waiting" : "active" },
        { label: "Ready to review", state: "waiting" },
      ]

  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
      <div>
        <p className="text-base font-semibold text-slate-900">
          {forTranslation ? (
            <>Uploading &ldquo;{fileName}&rdquo;</>
          ) : (
            <>Reading &ldquo;{fileName}&rdquo;</>
          )}
        </p>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          {forTranslation ? (
            <>
              The translation starts as soon as the upload is done. Don&apos;t
              close the page until then.
            </>
          ) : (
            <>
              Pulling the text into this section — this takes a few seconds.
              Don&apos;t close the page.
            </>
          )}
        </p>
      </div>
      <ul className="space-y-1.5 text-left text-sm">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2">
            {step.state === "done" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : step.state === "active" ? (
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            ) : (
              <span className="h-4 w-4 rounded-full border border-slate-300" />
            )}
            <span className={step.state === "waiting" ? "text-slate-400" : "text-slate-700"}>
              {step.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// No document yet. This used to be a 350px dashed hero for an action most
// sections take once and many never take at all, which pushed the writing area
// — the actual work — into a short box below the fold. It is a button now.
// Drag-and-drop still works, over the whole panel rather than over a target you
// have to aim at; the input stays mounted so dz.open() has something to click.
function UploadButton({
  dz,
  uploading,
}: {
  dz: ReturnType<typeof useDropzone>
  uploading: boolean
}) {
  // No input here: the panel mounts the one input dz.open() clicks. A second
  // copy would steal the dropzone's input ref from it.
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={dz.open}
        disabled={uploading}
        // The accepted formats ride on the label rather than a tooltip: the
        // picker filters to them anyway, so a PM holding a PDF should learn it
        // will not be taken before opening a dialog that hides their file.
        className="h-8 gap-1.5 border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      >
        {uploading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Extracting…
          </>
        ) : (
          <>
            <Upload className="h-3.5 w-3.5" />
            Upload a document
            <span className="font-normal text-slate-400">· DOCX or TXT</span>
          </>
        )}
      </Button>
    </>
  )
}

function FileCard({
  attachment,
  right,
}: {
  attachment: NonNullable<CycleReportSection["attachment"]>
  right?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-muted/30">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
        <FileText className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{attachment.filename}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {formatFileSize(attachment.file_size)} · uploaded{" "}
          <EventTime value={attachment.uploaded_at} inSentence withTime />
        </p>
      </div>
      {right}
    </div>
  )
}


/** Where a Batch 1 draft's starting text came from, as one short sentence. */
function baseTextOrigin(section: CycleReportSection): string {
  if (section.base_source === "company_description") return "It started from the company description."
  if (section.base_source === "previous_report") {
    return section.base_fiscal_year
      ? `It started from the uploaded FY${section.base_fiscal_year} annual report.`
      : "It started from the uploaded annual report."
  }
  if (section.base_source === "upload") {
    return section.base_file_name
      ? `It started from last year's text (${section.base_file_name}).`
      : "It started from last year's text (uploaded file)."
  }
  return section.base_fiscal_year
    ? `It started from the FY${section.base_fiscal_year} report.`
    : "It started from last year's text (previous report)."
}

/** The preview's highlight: the page's own (validation findings) plus the figures kept from last year. */
function withFigures(outer: RegExp | null, figures: string[]): RegExp | null {
  if (figures.length === 0) return outer
  const escaped = figures.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const sources = outer ? [outer.source, ...escaped] : escaped
  return new RegExp(sources.map((src) => `(?:${src})`).join("|"), "gi")
}
