"use client"

import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { ContentLanguage, CycleReportSection } from "@/types"
import { SECTION_MODES, SECTION_LAYERS } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck,
  FileText,
  MousePointerClick,
  Settings,
  Sparkles,
} from "lucide-react"
import { ProsePreview } from "@/components/ui/prose-preview"
import { AnalyzeSection } from "@/components/report/AnalyzeSection"
import { AttachSection } from "@/components/report/AttachSection"
import { ContentSection } from "@/components/report/ContentSection"
import { GenerateSection } from "@/components/report/GenerateSection"

// Shared header for every mode sub-component — title, layer chip, mode badge,
// and the section's content source. Exported so other mode panels (e.g.
// AttachSection in its own file) can render the same header.
export function SectionHeader({
  section,
  isRtl,
}: {
  section: CycleReportSection
  isRtl?: boolean
}) {
  const mode = SECTION_MODES[section.mode]
  const layer = SECTION_LAYERS[section.layer]
  return (
    <div className="shrink-0 px-8 pb-4 pt-6">
      <div className="mb-3 flex items-center gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
            layer?.color ?? "bg-slate-100 text-slate-600",
          )}
        >
          {layer?.label ?? section.layer}
        </span>
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
            mode?.color ?? "bg-slate-100 text-slate-600",
          )}
        >
          {mode?.label ?? section.mode}
        </span>
        <span className="text-xs capitalize text-slate-400">
          {section.content_source}
        </span>
      </div>
      <h2
        dir={isRtl ? "rtl" : "ltr"}
        className={cn(
          "text-xl font-bold leading-tight text-slate-900",
          isRtl ? "text-right" : "text-left",
        )}
      >
        {section.title}
      </h2>
    </div>
  )
}

// Read-only placeholder body shared by all three modes this stage.
function Placeholder({
  icon: Icon,
  message,
}: {
  icon: typeof Sparkles
  message: string
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
          <Icon className="h-6 w-6 text-muted-foreground" />
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">{message}</p>
      </div>
    </div>
  )
}

// System-rendered sections. The PM doesn't write or lock content for these —
// they're composed at assembly time from cycle metadata and the ordered section
// list. The TOC, for example, is always generated from the live section order.
// No lock or input is needed.
//
// For PMs who want to inject custom text into a system section, we offer a
// notes textarea that persists locally per cycle + section. Backend persistence
// is a future enhancement; the note shown here is a placeholder so the PM has
// somewhere to capture intent.
function AutoSection({
  section,
  cycleId,
  isRtl,
}: {
  section: CycleReportSection
  cycleId: string
  isRtl?: boolean
}) {
  const storageKey = `cycle:${cycleId}:auto-note:${section.section_code}`
  const isToc =
    /^(toc|table[-_ ]?of[-_ ]?contents)$/i.test(section.section_code) ||
    /table of contents/i.test(section.title)

  const [notes, setNotes] = useState("")
  const [savedNotes, setSavedNotes] = useState("")
  const [hydrated, setHydrated] = useState(false)

  // Hydrate from localStorage on first render — kept out of useEffect to avoid
  // SSR mismatch warnings; we render the textarea empty first and fill it in.
  if (typeof window !== "undefined" && !hydrated) {
    setHydrated(true)
    const stored = window.localStorage.getItem(storageKey) ?? ""
    setNotes(stored)
    setSavedNotes(stored)
  }

  const dirty = notes !== savedNotes

  const save = () => {
    try {
      window.localStorage.setItem(storageKey, notes)
      setSavedNotes(notes)
      toast.success("Notes saved (in this browser)")
    } catch {
      toast.error("Couldn't save notes — browser storage unavailable")
    }
  }

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <SectionHeader section={section} isRtl={isRtl} />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-8 py-6 space-y-5">
          <div className="flex flex-col items-center justify-center text-center py-8 px-4">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <Settings className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium mb-1.5">
              Rendered automatically at assembly
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-md">
              {isToc
                ? "The table of contents is generated from the ordered list of sections each time the report is assembled. No action needed here."
                : "This section is composed from cycle metadata (name, fiscal year, headline) at assembly time. No action needed — it always counts as ready."}
            </p>
          </div>

          {/* Custom notes — local-only for v1. Useful for capturing intent
              like "use the brand-team supplied cover image" or specific
              copy that a future backend hook can pick up. */}
          <div className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Optional notes
              </p>
              <span className="text-[11px] text-muted-foreground">
                Saved in this browser
              </span>
            </div>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isToc
                  ? "Notes for the TOC (e.g. any special ordering instructions)…"
                  : "Notes for this system section (e.g. cover image to use, headline tweaks)…"
              }
              rows={4}
              dir={isRtl ? "rtl" : "ltr"}
              className={cn(isRtl && "text-right")}
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground italic">
                Notes are not yet wired to the assembled report — backend
                support coming.
              </p>
              <Button
                size="sm"
                onClick={save}
                disabled={!dirty}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Save notes
              </Button>
            </div>
          </div>

          {/* Always-ready badge — auto sections need no lock. */}
          <div className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 dark:border-green-900/50 dark:bg-green-950/25">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
              <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Always ready
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                System sections don&apos;t need to be locked — they&apos;re
                always included in the assembled report.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Read-only view for a signed-off report. Assembly alone no longer lands here
// — it is undoable and the backend still takes writes, so an assembled report
// stays editable. Sign-off is the one thing that is final.
function AssembledView({
  section,
  isRtl,
  withClient = false,
  lockedNote,
}: {
  section: CycleReportSection
  isRtl?: boolean
  /** Read-only because the client has the review link, not because it is signed off. */
  withClient?: boolean
  /** Says why instead, e.g. Batch 1 is with the client (batch delivery). May hold a button. */
  lockedNote?: ReactNode
}) {
  const content = section.content ?? ""
  const attachment = section.attachment

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <SectionHeader section={section} isRtl={isRtl} />
      <div className="flex-1 overflow-y-auto">
        <div className="px-8 py-6 space-y-5">
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
            <FileCheck className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {lockedNote
                ? lockedNote
                : withClient
                ? "The report was sent to the client, so the Builder is closed. Make changes with Edit report on the report page."
                : "This report is approved and locked — it can no longer be edited."}
            </span>
          </div>

          {attachment && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-100">
                <FileText className="h-5 w-5 text-slate-400" />
              </div>
              <p className="text-sm font-medium truncate flex-1 min-w-0 text-slate-900">
                {attachment.filename}
              </p>
            </div>
          )}

          <div
            dir={isRtl ? "rtl" : "ltr"}
            className={cn("rounded-xl border border-slate-200 bg-white p-6", isRtl && "text-right")}
          >
            {content.trim() ? (
              <ProsePreview content={content} />
            ) : (
              <p className="text-sm text-slate-400 italic">No content.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// The architectural seam: switches on section.mode. Stage 7 will swap the
// generate body without touching this switch.
export function SectionDetail({
  section,
  cycleId,
  stale = false,
  reportLocked = false,
  withClient = false,
  hasFindings = false,
  contentLanguage = "english",
  isRtl = false,
  lockedNote,
  batchMode = false,
}: {
  section: CycleReportSection | null
  cycleId: string
  // A report was assembled and a section has changed since, so what is on the
  // report page no longer matches what is on screen here.
  stale?: boolean
  // The report has been signed off. Every write path 409s, so nothing is
  // editable.
  reportLocked?: boolean
  // Locked because the client has the review link (it opens again after).
  withClient?: boolean
  // The last validation found something in this section. It is being fixed,
  // so the start-over buttons (Regenerate, Re-run Analysis) are hidden: a
  // fresh draft would make the findings meaningless.
  hasFindings?: boolean
  contentLanguage?: ContentLanguage
  isRtl?: boolean
  /** Why it is read-only, when the default wording doesn't fit (Batch 1). May hold a button. */
  lockedNote?: ReactNode
  /** The cycle is built in batches (no Builder "Draft it for me"). */
  batchMode?: boolean
}) {
  if (!section) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={MousePointerClick}
          title="Select a section"
          description="Pick a section from the list to see its details."
        />
      </div>
    )
  }

  // Approved and locked → everything is read-only.
  if (reportLocked) {
    return (
      <AssembledView section={section} isRtl={isRtl} withClient={withClient} lockedNote={lockedNote} />
    )
  }

  // Assembling is not approving: the report is still a draft and the backend
  // still accepts section writes (`_assert_report_editable` only fires on the
  // signed-off statuses). So an assembled report is editable — it just goes
  // stale until it is assembled again, which the notice says out loud.
  //
  // Keyed off `stale`, not "a report exists", so this and the header button
  // are driven by one fact. Wired to the latter it appeared the moment a
  // report was assembled, telling the PM to press an "Assemble again" button
  // that only appears once something has actually changed.
  const panel = (
    <SectionPanel
      section={section}
      cycleId={cycleId}
      hasFindings={hasFindings}
      contentLanguage={contentLanguage}
      isRtl={isRtl}
      batchMode={batchMode}
    />
  )
  if (!stale) return panel

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <StaleReportNotice />
      {panel}
    </div>
  )
}

// Editing after an assemble leaves the assembled report behind — say so, and
// say what to do about it. A banner rather than a wall: the edit is allowed.
//
// It points at the header button rather than linking anywhere: once a section
// changes, AssembleEntry turns itself into "Assemble again", so the fix is
// already on screen.
function StaleReportNotice() {
  return (
    <div className="flex items-start gap-2.5 border-b border-amber-200 bg-amber-50 px-8 py-3 text-sm text-amber-800">
      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>
        This report has already been assembled. Anything you change here
        won&apos;t appear in it until you press{" "}
        <span className="font-medium">Assemble again</span> at the top of the
        page.
      </span>
    </div>
  )
}

// The mode switch. Every branch here is editable — the read-only cases are
// handled by SectionDetail above, before this is reached.
function SectionPanel({
  section,
  cycleId,
  hasFindings,
  contentLanguage,
  isRtl,
  batchMode = false,
}: {
  section: CycleReportSection
  cycleId: string
  hasFindings: boolean
  contentLanguage: ContentLanguage
  isRtl?: boolean
  batchMode?: boolean
}) {
  // Extract-mode takes its content from a person: upload a document (the
  // backend extracts its text) OR type it — either alone is enough to lock.
  // Same panel as the manual sections below. Takes priority over the
  // ai_allowed branch. Keyed by section_code for the same reason as there:
  // the editor is always mounted, so without a remount an unsaved draft would
  // bleed into the next section.
  if (section.mode === "extract") {
    return <ContentSection key={section.section_code} section={section} cycleId={cycleId} contentLanguage={contentLanguage} isRtl={isRtl} batchMode={batchMode} />
  }

  // Analyze-mode: structured Markdown findings from the analyze agent. No
  // document — department digests are the source. Locks like generate.
  if (section.mode === "analyze") {
    return <AnalyzeSection section={section} cycleId={cycleId} hasFindings={hasFindings} contentLanguage={contentLanguage} isRtl={isRtl} />
  }

  // Manual sections (PM provides the content themselves) override mode-based
  // UI — no source picker and no Generate button. The input shape depends on
  // the section's content_source:
  //   - narrative → upload-or-type editor (ContentSection)
  //   - structured / financials / composite → file upload (AttachSection)
  //
  // Two ways to be manual. The catalogue's human-voice sections say so with
  // ai_allowed=false. A company's own section says so with mode='manual' while
  // keeping ai_allowed=true, because on those rows the flag means "AI is
  // permitted if you choose it" and the PM must stay able to switch back.
  // Testing only the flag sent those straight past every branch below into the
  // switch's `default:` — "Unknown section mode.", a dead screen, right after
  // the PM had explicitly chosen Manual on the plan.
  if (section.mode === "manual" || !section.ai_allowed) {
    if (section.content_source === "narrative") {
      // key by section_code so the editor remounts (and its draft/seed state
      // resets) when switching sections — without it, an unsaved section's
      // seeded draft would bleed into the next unsaved section (both have empty
      // server content, so the in-place reset can't tell them apart).
      return <ContentSection key={section.section_code} section={section} cycleId={cycleId} contentLanguage={contentLanguage} isRtl={isRtl} batchMode={batchMode} />
    }
    return <AttachSection section={section} cycleId={cycleId} isRtl={isRtl} />
  }

  // Only generate / attach / auto can still be here — tsc narrows the rest away, so
  // adding a `case "manual"` below is a compile error. That narrowing is the proof the
  // branch above catches every manual section.
  switch (section.mode) {
    case "generate":
      return <GenerateSection section={section} cycleId={cycleId} hasFindings={hasFindings} isRtl={isRtl} />
    case "attach":
      return <AttachSection section={section} cycleId={cycleId} isRtl={isRtl} />
    case "auto":
      return <AutoSection section={section} cycleId={cycleId} isRtl={isRtl} />
    default:
      return (
        <div className="flex flex-1 flex-col min-h-0">
          <SectionHeader section={section} isRtl={isRtl} />
          <Placeholder icon={FileText} message="Unknown section mode." />
        </div>
      )
  }
}
