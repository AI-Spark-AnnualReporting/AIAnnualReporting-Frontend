"use client"

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useState, type ReactNode } from "react"
import { AlertCircle, Check, CheckCircle2, ChevronDown, GripVertical, Loader2, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useIsRemoving, useRemoveOptional, useReorderSections } from "@/hooks/useReportBuilder"
import { SECTION_LAYERS, SECTION_MODES } from "@/lib/constants"
import { cn } from "@/lib/utils"
import {
  PICKABLE_SECTION_MODES,
  type CycleReportSection,
  type FeederMapEntry,
  type PickableSectionMode,
  type SectionMode,
  type WritingStyle,
} from "@/types"
import {
  THEME_SOURCE_NOTE,
  isThemeSection,
  takesWritingStyle,
  type PendingSourceChange,
  type PendingSources,
} from "@/lib/pendingSectionSources"
import { FeederPicker, type FeederDepartment } from "./FeederPicker"
import { BatchOneSourcePicker, DOCUMENT_LATER_TEXT } from "./BatchOneSourcePicker"
import type { BatchOneSource } from "@/lib/api/pm"

interface PlanSectionGridProps {
  cycleId: string
  sections: CycleReportSection[]
  feeders: FeederMapEntry[]
  departments: FeederDepartment[]
  /** Report a source edit upward; the step saves them all on Continue. */
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  /** Unsaved edits, so a staged mode shows on the card and stops it reading as undecided. */
  pending?: PendingSources
  readOnly?: boolean
  /** Arabic cycles render section titles right-to-left. */
  isRtl?: boolean
  /** Batch 1 screen only (batch delivery): which sections are in Batch 1. */
  batchOne?: BatchOneChoice
  /** Batch 2 … N screen only (batch delivery): which sections are in the batch. */
  laterBatch?: LaterBatchChoice
}

/**
 * On the Batch 1 screen the tiles also carry a Batch 1 pill. Departments are
 * not linked yet there: sources are picked on the Plan page later (building
 * the plan sets them), so the source area and mode are shown, not edited.
 */
export interface BatchOneChoice {
  codes: string[]
  onToggle: (sectionCode: string) => void
  /** "Drafted for you" sections: where the AI's starting text comes from (upload box when missing). */
  renderBaseText?: (sectionCode: string) => ReactNode
  /** "Drafted for you" sections in Batch 1 still missing last year's text (amber, like other blockers). */
  needsBaseText?: string[]
  /** "Drafted for you" sections: the source the PM chose ("Choose source"), if any. */
  sourceOf?: (sectionCode: string) => BatchOneSource | undefined
  onSourceChange?: (sectionCode: string, source: BatchOneSource) => void
  /** "Drafted for you" sections in Batch 1 with no source chosen yet (amber, blocks Continue). */
  needsSource?: string[]
}

/**
 * On a Batch 2 … N screen (user decision 2026-12-09: the same grid as the Plan
 * page). Sections the batch can take carry a Batch N pill:
 * - "new": not written yet. Its departments are picked here.
 * - "earlier": written in an earlier batch; the pill reads "Update in Batch N".
 *   Its departments stay (they can't be removed); new ones can be added.
 * Every other section is shown as it is.
 */
export interface LaterBatchChoice {
  batchNo: number
  /** The screen's name on the pills: "Batch N", or "Draft 1". */
  label: string
  codes: string[]
  onToggle: (sectionCode: string) => void
  /** The sections this batch can take, and how. */
  kinds: Record<string, "new" | "earlier">
  /** The departments picked per section: all of a new one's, the added ones of an earlier one. */
  links: Record<string, string[]>
  onLinksChange: (sectionCode: string, departmentCodes: string[]) => void
  /** Sections the client commented on: they need no department. */
  departmentsOptional: string[]
}

/**
 * The sections "Draft it for me" offers in Batch 1: the Chairman's Statement,
 * the CEO's Review and About the Company. The backend decides, because a company's
 * own outline names them its own way ("Chairman's Message", "About Almarai").
 */
export function isDraftedForYou(section: CycleReportSection): boolean {
  return section.drafted_for_you === true
}

/**
 * Any section can be in a batch except the ones made automatically (the
 * cover, the Table of Contents). User decision 2026-12-10.
 */
export function canBeInBatchOne(section: CycleReportSection): boolean {
  return section.mode !== "auto"
}

/** Batch 1: the AI writes AI-written sections and drafts the "Draft it for me" ones; the PM fills the rest. */
export function aiWritesInBatchOne(section: CycleReportSection): boolean {
  if (isDraftedForYou(section)) return true
  return section.mode === "generate" && section.ai_allowed
}

/** Batch 2 … N: the AI writes AI-written sections and analyses Analyze ones from departments; the PM fills the rest. */
export function aiWritesInLaterBatch(section: CycleReportSection): boolean {
  if (section.mode === "analyze") return true
  return section.mode === "generate" && section.ai_allowed
}

const FILLED_BY_PM_TEXT = "You fill this in the Report Builder."

export function PlanSectionGrid({
  cycleId,
  sections,
  feeders,
  departments,
  onPendingChange,
  pending = {},
  readOnly,
  isRtl,
  batchOne,
  laterBatch,
}: PlanSectionGridProps) {
  const reorder = useReorderSections(cycleId)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // Index the feeder map once — it carries departments, the section's mode, and
  // whether a document has been uploaded. The feeder map's `mode` is the
  // authority (the sections list can lag a mode switch).
  const feederByCode = new Map(feeders.map((f) => [f.section_code, f]))
  const deptByCode = new Map(
    departments.map((d) => [d.department_code, d.department_name]),
  )
  const ids = sections.map((s) => s.section_code)

  const onDragEnd = (event: DragEndEvent) => {
    if (readOnly) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = ids.indexOf(String(active.id))
    const newIndex = ids.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const next = arrayMove(ids, oldIndex, newIndex)
    reorder.mutate({ orderedSectionCodes: next })
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {sections.map((s, i) => {
            // `feeders` already carries any unsaved edits (applyPending runs
            // once at the top of the step), so this is what the PM sees.
            const entry = feederByCode.get(s.section_code)
            // A staged mode wins over both. It has to be read separately rather than
            // off the merged feeder map, because manual sections are not IN that map —
            // the backend's feeder view carries only generate/extract/analyze.
            const pendingMode = pending[s.section_code]?.mode
            const effectiveMode = pendingMode ?? entry?.mode ?? s.mode
            const isExtract = effectiveMode === "extract"
            const isAnalyze = effectiveMode === "analyze"
            return (
              <SectionTile
                key={s.section_code}
                index={i}
                cycleId={cycleId}
                section={s}
                feederCodes={entry?.departments ?? []}
                documentUploaded={entry?.document_uploaded ?? false}
                isExtract={isExtract}
                isAnalyze={isAnalyze}
                departments={departments}
                deptByCode={deptByCode}
                onPendingChange={onPendingChange}
                pendingMode={pendingMode}
                pendingStyle={pending[s.section_code]?.writing_style}
                readOnly={readOnly}
                isRtl={isRtl}
                batchOne={batchOne}
                laterBatch={laterBatch}
              />
            )
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}

function SectionTile({
  index,
  cycleId,
  section,
  feederCodes,
  documentUploaded,
  isExtract,
  isAnalyze,
  departments,
  deptByCode,
  onPendingChange,
  pendingMode,
  pendingStyle,
  readOnly,
  isRtl,
  batchOne,
  laterBatch,
}: {
  index: number
  cycleId: string
  section: CycleReportSection
  feederCodes: string[]
  documentUploaded: boolean
  isExtract: boolean
  isAnalyze: boolean
  departments: FeederDepartment[]
  deptByCode: Map<string, string>
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  pendingMode?: SectionMode
  pendingStyle?: WritingStyle
  readOnly?: boolean
  isRtl?: boolean
  batchOne?: BatchOneChoice
  laterBatch?: LaterBatchChoice
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.section_code, disabled: readOnly })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  // The feeder map's mode wins (the sections list can lag a mode switch).
  // The mode the PM just picked (unsaved) wins over the saved one, exactly as in
  // the page's counters. Reading only `section.mode` here made a Manual section
  // switched to AI-written keep its Manual card (no source or style picker) while
  // the counter already asked for both — a warning nobody could clear.
  const chosenMode = pendingMode ?? section.mode
  const effectiveMode = isExtract ? "extract" : isAnalyze ? "analyze" : chosenMode
  const layer = SECTION_LAYERS[section.layer]
  // Generate and analyze sections both require department feeders as their source.
  const onBatchScreen = !!batchOne || !!laterBatch
  const inBatchOne = !!batchOne?.codes.includes(section.section_code)
  // Batch 2 … N: how this batch can take the section, if at all, and whether it is picked.
  const laterKind = laterBatch?.kinds[section.section_code]
  const inLaterBatch = !!laterBatch?.codes.includes(section.section_code)
  // Earlier batches are added to, never deleted from (user decision 2026-12-09).
  const writtenInBatch = !!section.batch_no && !!section.content?.trim()
  // On a batch screen these show no mode. In Batch 1 they get "Choose source" instead.
  const statementOnBatchScreen = onBatchScreen && isDraftedForYou(section)
  const needsSource =
    !onBatchScreen &&
    !isExtract &&
    !isThemeSection(section.section_code) &&
    (isAnalyze || chosenMode === "generate") &&
    section.ai_allowed &&
    feederCodes.length === 0
  // A section whose mode nobody has chosen yet gets the same amber treatment: it is
  // the other thing that blocks Continue, so it should look the same.
  const needsMode = !onBatchScreen && !section.mode_confirmed && !pendingMode
  // Batch 1: a "Drafted for you" section with no last-year text blocks Go ahead.
  const needsBaseText = inBatchOne && !!batchOne?.needsBaseText?.includes(section.section_code)
  // Batch 1: a "Drafted for you" section's chosen source; one with none blocks Continue.
  const startSource = statementOnBatchScreen ? batchOne?.sourceOf?.(section.section_code) : undefined
  const needsStartSource = inBatchOne && !!batchOne?.needsSource?.includes(section.section_code)
  // "Document later": the AI doesn't write it in Batch 1, so it needs no writing style.
  const documentLater = statementOnBatchScreen && startSource === "later"
  // Batch 1 drafts these from last year's text, so a writing style is never used.
  const draftedInBatchOne = !!batchOne && isDraftedForYou(section)
  // An AI-written or analyze section with no style blocks the plan.
  const showsStyle = takesWritingStyle(effectiveMode, section.ai_allowed)
  // On the Batch 1 screen only the Batch 1 sections need one now.
  const needsStyle =
    !readOnly &&
    showsStyle &&
    (!onBatchScreen ||
      (inBatchOne && aiWritesInBatchOne(section) && !draftedInBatchOne) ||
      (inLaterBatch && laterKind === "new" && aiWritesInLaterBatch(section))) &&
    !(pendingStyle ?? section.writing_style)
  // Being removed: faded and not clickable until the server answers (a few
  // seconds), so it doesn't look like the click did nothing. The rest of the
  // page stays usable.
  const removing = useIsRemoving(cycleId, section.section_code)
  // On a batch screen a section the PM fills has no writing style to pick.
  const filledByPm =
    (!!batchOne && (!aiWritesInBatchOne(section) || documentLater)) ||
    (!!laterBatch && laterKind === "new" && !aiWritesInLaterBatch(section))

  return (
    <div
      ref={setNodeRef}
      style={style}
      aria-busy={removing}
      className={cn(
        "group relative rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition-all",
        "hover:shadow-md",
        (needsSource || needsMode || needsStyle || needsBaseText || needsStartSource) && "border-amber-200",
        isDragging && "z-10 opacity-60 shadow-lg ring-2 ring-indigo-300",
        removing && "pointer-events-none opacity-40",
      )}
    >
      {(needsSource || needsMode || needsStyle || needsBaseText || needsStartSource) && (
        <div className="absolute left-0 top-0 h-full w-1 rounded-l-2xl bg-amber-400" />
      )}
      {/* dir on the row so the drag handle, the "01" number chip and the badges
          below mirror to the right for Arabic — not just the title text. */}
      <div dir={isRtl ? "rtl" : "ltr"} className="flex items-start gap-3">
        {!readOnly && (
          <button
            type="button"
            className="mt-0.5 shrink-0 cursor-grab touch-none text-slate-300 hover:text-slate-600 active:cursor-grabbing"
            aria-label="Drag to reorder"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        <span className="mt-0.5 inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold tabular-nums text-slate-500">
          {String(index + 1).padStart(2, "0")}
        </span>

        <div className="min-w-0 flex-1 space-y-2.5">
          <h3 className="text-sm font-semibold leading-snug text-slate-900 text-start">
            {section.title}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
                layer?.color,
              )}
            >
              {layer?.label ?? section.layer}
            </span>
            {!statementOnBatchScreen && (
              <ModePicker
                section={section}
                effectiveMode={effectiveMode}
                pendingMode={pendingMode}
                onPendingChange={onPendingChange}
                readOnly={readOnly || onBatchScreen}
              />
            )}
            {showsStyle && !filledByPm && !draftedInBatchOne && (
              <StylePicker
                section={section}
                pendingStyle={pendingStyle}
                onPendingChange={onPendingChange}
                // On a Batch 2 … N screen only a new section's style is chosen; a written one keeps its own.
                readOnly={readOnly || (!!laterBatch && laterKind !== "new")}
              />
            )}
            {batchOne && canBeInBatchOne(section) && (
              <BatchOnePill
                inBatchOne={inBatchOne}
                offLabel="Not in Batch 1"
                onToggle={() => batchOne.onToggle(section.section_code)}
              />
            )}
            {laterBatch && laterKind && (
              <BatchOnePill
                inBatchOne={inLaterBatch}
                onLabel={laterKind === "earlier" ? `Update in ${laterBatch.label}` : laterBatch.label}
                offLabel={laterKind === "earlier" ? `Batch ${section.batch_no}` : `Not in ${laterBatch.label}`}
                onToggle={() => laterBatch.onToggle(section.section_code)}
              />
            )}
          </div>
          {laterBatch ? (
            laterKind === "new" && filledByPm ? (
              <p className="text-xs italic text-slate-500">{FILLED_BY_PM_TEXT}</p>
            ) : laterKind ? (
              <BatchDepartments
                section={section}
                lockedCodes={laterKind === "earlier" ? (section.feeders ?? []) : []}
                links={laterBatch.links[section.section_code] ?? []}
                onLinksChange={laterBatch.onLinksChange}
                departments={departments}
                deptByCode={deptByCode}
                optional={
                  (laterKind === "earlier" && laterBatch.departmentsOptional.includes(section.section_code)) ||
                  // Theme Rationale is written from the theme; departments only add to it.
                  (laterKind === "new" && isThemeSection(section.section_code))
                }
                needed={inLaterBatch}
              />
            ) : (
              // Nothing to pick here (e.g. a section the PM filled in an earlier batch).
              section.batch_no != null && (
                <p className="text-xs italic text-slate-500">In Batch {section.batch_no}.</p>
              )
            )
          ) : onBatchScreen ? (
            inBatchOne &&
            (statementOnBatchScreen ? (
              <BatchOneStart
                title={section.title}
                source={startSource}
                onChange={(next) => batchOne?.onSourceChange?.(section.section_code, next)}
                baseText={batchOne?.renderBaseText?.(section.section_code)}
              />
            ) : (
              <p className="text-xs italic text-slate-500">
                {!aiWritesInBatchOne(section)
                  ? FILLED_BY_PM_TEXT
                  : "Written from the company description, the strategic brief, the concept messages and any uploaded meetings, in the company's tone."}
              </p>
            ))
          ) : (
          <FeederArea
            section={section}
            mode={chosenMode}
            feederCodes={feederCodes}
            documentUploaded={documentUploaded}
            isExtract={isExtract}
            isAnalyze={isAnalyze}
            departments={departments}
            deptByCode={deptByCode}
            onPendingChange={onPendingChange}
            readOnly={readOnly}
          />
          )}
        </div>

        {!readOnly && !writtenInBatch && <RemoveSection cycleId={cycleId} section={section} />}
      </div>
    </div>
  )
}

// How this section gets produced. Three choices, and they are the PM's — a section
// arrives preselected only when the extraction-time classifier was at least 95% sure,
// and `mode_confirmed: false` means nobody has decided, so the trigger shows nothing
// chosen rather than quietly claiming the section is AI-written.
//
// 'analyze', 'auto' and 'attach' are not offered. Analyze is reached from the source
// dropdown below (it is a department-feeder configuration, not a source choice), and the
// other two are set by the system. Those render as a plain badge, as before.
/** onLabel ("Batch 1" by default) or offLabel (e.g. "Not in Batch 1"); click to switch. */
function BatchOnePill({
  inBatchOne,
  offLabel,
  onLabel = "Batch 1",
  onToggle,
}: {
  inBatchOne: boolean
  offLabel: string
  onLabel?: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={inBatchOne}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        inBatchOne
          ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
      )}
    >
      {inBatchOne && <Check className="h-3 w-3" />}
      {inBatchOne ? onLabel : offLabel}
    </button>
  )
}

function ModePicker({
  section,
  effectiveMode,
  pendingMode,
  onPendingChange,
  readOnly,
}: {
  section: CycleReportSection
  effectiveMode: string
  pendingMode?: SectionMode
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  readOnly?: boolean
}) {
  // Stages the choice rather than saving it, so this and the "Upload document later"
  // tick below write to ONE place. Two controls posting the same field straight to the
  // server is how they end up disagreeing — the tick batches, so this must too.
  const badge = SECTION_MODES[effectiveMode as keyof typeof SECTION_MODES]
  const pickable = (PICKABLE_SECTION_MODES as readonly string[]).includes(effectiveMode)
  // A staged choice counts as decided, matching what the plan screen's "needs a mode"
  // counter reads — otherwise picking one left the card still flagged until Start Building.
  const undecided = !section.mode_confirmed && !pendingMode

  const pill = (extra?: string) =>
    cn(
      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
      extra,
    )

  if (readOnly || !pickable) {
    return (
      <span className={pill(badge?.color ?? "bg-slate-100 text-slate-600")}>
        {badge?.label ?? section.mode}
      </span>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={pill(
            cn(
              "border transition-colors",
              undecided
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : cn(badge?.color, "hover:brightness-95"),
            ),
          )}
        >
          {undecided ? (
            <>
              <AlertCircle className="h-3 w-3" />
              Choose a mode
            </>
          ) : (
            badge?.label ?? section.mode
          )}
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {PICKABLE_SECTION_MODES.map((m: PickableSectionMode) => {
          const meta = SECTION_MODES[m]
          const active = !undecided && effectiveMode === m
          return (
            <DropdownMenuItem
              key={m}
              className="flex items-start gap-2"
              onSelect={() =>
                onPendingChange(section.section_code, {
                  mode: m,
                  // Switching to extract clears feeders server-side, so clear them
                  // locally too and the card shows exactly what the save will produce.
                  ...(m === "generate" ? {} : { feeders: [] }),
                })
              }
            >
              <Check
                className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", !active && "opacity-0")}
              />
              <span className="min-w-0">
                <span className="block text-xs font-medium">{meta.label}</span>
                <span className="block text-[11px] leading-snug text-muted-foreground">
                  {meta.hint}
                </span>
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Batch 1, a "Drafted for you" section: "Starts from [Choose source]", then
 * last year's text (Draft it for me) or the Document later line.
 */
function BatchOneStart({
  title,
  source,
  onChange,
  baseText,
}: {
  title: string
  source: BatchOneSource | undefined
  onChange: (source: BatchOneSource) => void
  baseText: ReactNode
}) {
  return (
    <div className="space-y-2">
      <BatchOneSourcePicker title={title} source={source} onChange={onChange} />
      {source === "draft" && baseText}
      {source === "later" && <p className="text-xs leading-relaxed text-slate-600">{DOCUMENT_LATER_TEXT}</p>}
      {!source && <p className="text-xs text-amber-700">Choose how this section starts.</p>}
    </div>
  )
}

export const WRITING_STYLES: { value: WritingStyle; label: string; hint: string }[] = [
  { value: "paragraphs", label: "Paragraphs", hint: "Flowing narrative text" },
  { value: "bullets", label: "Bullet points", hint: "Short points under each subheading" },
  { value: "ai", label: "Let AI decide", hint: "Paragraphs, bullets or a mix — whatever suits the material" },
]

// How the AI lays this section out. Staged like the mode, and saved with the
// feeders on Start Building. Required: until the PM picks, the pill is amber
// ("Choose writing style") and the plan can't advance — the same treatment as
// an unchosen mode. A locked plan from before the rule shows an unpicked
// section as "Paragraphs", since that is what the AI used.
export function StylePicker({
  section,
  pendingStyle,
  onPendingChange,
  readOnly,
}: {
  section: CycleReportSection
  pendingStyle?: WritingStyle
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  readOnly?: boolean
}) {
  const current = pendingStyle ?? section.writing_style ?? null
  const label = WRITING_STYLES.find((s) => s.value === current)?.label
  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"

  if (readOnly) {
    return (
      <span className={cn(pill, "bg-slate-100 text-slate-600")}>
        {label ?? "Paragraphs"}
      </span>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            pill,
            "border transition-colors",
            // Amber, like "Choose a mode": an unpicked style blocks Continue.
            label
              ? "border-transparent bg-slate-100 text-slate-600 hover:bg-slate-200"
              : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100",
          )}
          title="How the AI writes this section"
        >
          {!label && <AlertCircle className="h-3 w-3" />}
          {label ?? "Choose writing style"}
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {WRITING_STYLES.map((option) => (
          <DropdownMenuItem
            key={option.value}
            className="flex items-start gap-2"
            onSelect={() =>
              onPendingChange(section.section_code, { writing_style: option.value })
            }
          >
            <Check
              className={cn(
                "mt-0.5 h-3.5 w-3.5 shrink-0",
                current !== option.value && "opacity-0",
              )}
            />
            <span className="min-w-0">
              <span className="block text-xs font-medium">{option.label}</span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                {option.hint}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FeederArea({
  section,
  mode,
  feederCodes,
  documentUploaded,
  isExtract,
  isAnalyze,
  departments,
  deptByCode,
  onPendingChange,
  readOnly,
}: {
  section: CycleReportSection
  // The mode to show: the PM's unsaved pick, else the saved one.
  mode: SectionMode
  feederCodes: string[]
  documentUploaded: boolean
  isExtract: boolean
  isAnalyze: boolean
  departments: FeederDepartment[]
  deptByCode: Map<string, string>
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  readOnly?: boolean
}) {
  // Manual sections (PM writes/uploads directly) — no sources to assign.
  // Two ways to be manual now. The catalogue's human-voice sections say so with
  // ai_allowed=false; a company section says so with mode='manual' while keeping
  // ai_allowed=true, because on those rows the flag means "AI is permitted if you
  // choose it" and the PM must stay able to switch back.
  // Theme Rationale reads the theme, not departments — nothing to pick.
  if (isThemeSection(section.section_code) && !isExtract && !isAnalyze) {
    return <p className="text-xs text-muted-foreground italic">{THEME_SOURCE_NOTE}</p>
  }
  if ((mode === "manual" || !section.ai_allowed) && !isExtract && !isAnalyze) {
    return (
      <p className="text-xs text-muted-foreground italic">
        {section.content_source === "narrative"
          ? "Manual — written by the PM"
          : "Manual — file uploaded by the PM"}
      </p>
    )
  }
  if (!isExtract && !isAnalyze && mode === "attach") {
    return <p className="text-xs text-muted-foreground italic">Uploaded separately</p>
  }
  if (!isExtract && !isAnalyze && mode === "auto") {
    return <p className="text-xs text-muted-foreground italic">System-generated</p>
  }

  // Generate, extract, and analyze sections share one source picker.
  // The mode toggles switch between these three — extract is document-based,
  // analyze and generate are department-based.
  return (
    <SourcesFeederArea
      section={section}
      feederCodes={feederCodes}
      documentUploaded={documentUploaded}
      isExtract={isExtract}
      isAnalyze={isAnalyze}
      departments={departments}
      deptByCode={deptByCode}
      onPendingChange={onPendingChange}
      readOnly={readOnly}
    />
  )
}

// One dropdown holds the sources: department feeders (checkboxes) and an
// "Upload document later" toggle (→ extract mode). Neither is written here —
// both are reported upward and saved together when the PM continues.
function SourcesFeederArea({
  section,
  feederCodes,
  documentUploaded,
  isExtract,
  isAnalyze,
  departments,
  deptByCode,
  onPendingChange,
  readOnly,
}: {
  section: CycleReportSection
  feederCodes: string[]
  documentUploaded: boolean
  isExtract: boolean
  isAnalyze: boolean
  departments: FeederDepartment[]
  deptByCode: Map<string, string>
  onPendingChange: (sectionCode: string, change: PendingSourceChange) => void
  readOnly?: boolean
}) {
  const hasDoc = documentUploaded || !!section.attachment
  const hasDepts = feederCodes.length > 0

  // Generate and analyze need a department source; extract is sourced by document.
  const showAmber = !isExtract && !hasDepts

  const deptPills = feederCodes.map((code) => (
    <span
      key={code}
      className="inline-flex items-center rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground"
    >
      {deptByCode.get(code) ?? code}
    </span>
  ))

  const docChip = isExtract ? (
    <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
      {hasDoc ? (
        <CheckCircle2 className="h-3 w-3 text-green-600 dark:text-green-400" />
      ) : (
        <Upload className="h-3 w-3" />
      )}
      {hasDoc ? "Document" : "Document later"}
    </span>
  ) : null

  const analyzeChip = isAnalyze ? (
    <span className="inline-flex items-center gap-1 rounded-sm bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/30 dark:border-indigo-900/50 dark:text-indigo-300">
      Analyze
    </span>
  ) : null

  // Read-only (locked plan) — summarize the chosen sources, no picker.
  if (readOnly) {
    return (
      <div className="text-xs">
        {hasDepts || isExtract ? (
          <span className="flex flex-wrap items-center gap-1">
            {deptPills}
            {docChip}
            {analyzeChip}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
            <AlertCircle className="h-3 w-3" />
            <span>No source</span>
          </span>
        )}
      </div>
    )
  }

  // Nothing left to choose: extract has no departments, and a section AI may
  // never draft has no source-mode toggle either. Show the chips alone rather
  // than a trigger that opens an empty menu.
  if (isExtract && !section.ai_allowed) {
    return (
      <div className="text-xs">
        <span className="flex flex-wrap items-center gap-1">{docChip}</span>
      </div>
    )
  }

  return (
    <FeederPicker
      sectionCode={section.section_code}
      departments={departments}
      onFeedersChange={(sectionCode, departmentCodes) =>
        onPendingChange(sectionCode, { feeders: departmentCodes })
      }
      // An AI-written section keeps its departments live even in extract mode:
      // the two sources are a reversible choice, and clicking a department flips
      // the section back to generate (the picker sequences that). Only a section
      // AI may never draft is document-only, and it has no unticked state.
      departmentsApply={!isExtract || section.ai_allowed}
      selected={feederCodes}
      // Analyze sections: departments only — no source-mode switcher.
      // Generate sections: show "Upload document later" to switch to extract.
      // Extract sections: "Upload document later" is checked (toggle back to generate).
      // The toggle is binary: ticked means extract, unticked means generate. A
      // section AI may never draft has no valid unticked state, so offering it
      // let a PM set mode='generate' on one the backend will always refuse to
      // generate — the plan card then read the mode and said "AI-written" while
      // the builder read ai_allowed and showed an upload box. It was one-way
      // too: once flipped the section rendered as manual and the toggle
      // vanished, so it could not be flipped back.
      //
      // Department feeders and the analyze toggle stay available — analyze is
      // the standing configuration for several ai_allowed=false sections.
      documentOption={
        isAnalyze || !section.ai_allowed
          ? undefined
          : {
              checked: isExtract,
              // Switching to extract clears feeders server-side, so the local
              // edit clears them too — what the card shows is then exactly what
              // the save will produce.
              onChange: (next) =>
                onPendingChange(section.section_code, {
                  mode: next ? "extract" : "generate",
                  ...(next ? { feeders: [] } : {}),
                }),
            }
      }
    >
      <button
        type="button"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-all text-left",
          showAmber
            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
            : "border-input bg-background hover:bg-accent",
        )}
      >
        {hasDepts || isExtract ? (
          <span className="flex flex-wrap items-center gap-1">
            {deptPills}
            {docChip}
            {analyzeChip}
            <span className="text-muted-foreground">edit</span>
          </span>
        ) : (
          <>
            <AlertCircle className="h-3.5 w-3.5" />
            <span className="font-medium">Needs a source</span>
          </>
        )}
      </button>
    </FeederPicker>
  )
}

/**
 * A Batch 2 … N section's departments. An earlier batch's departments are
 * shown locked (no remove); departments are added with the picker. A picked
 * section without a department is flagged amber, unless the client commented
 * on it (the AI then makes their changes, so no department is needed).
 */
function BatchDepartments({
  section,
  lockedCodes,
  links,
  onLinksChange,
  departments,
  deptByCode,
  optional,
  needed,
}: {
  section: CycleReportSection
  lockedCodes: string[]
  links: string[]
  onLinksChange: (sectionCode: string, departmentCodes: string[]) => void
  departments: FeederDepartment[]
  deptByCode: Map<string, string>
  optional: boolean
  needed: boolean
}) {
  const addable = departments.filter((d) => !lockedCodes.includes(d.department_code))
  const missing = needed && links.length === 0 && lockedCodes.length === 0 && !optional
  const missingUpdate = needed && links.length === 0 && lockedCodes.length > 0 && !optional
  const amber = missing || missingUpdate
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {lockedCodes.map((code) => (
        <span
          key={code}
          title="Used in an earlier batch, so it can't be removed"
          className="inline-flex items-center rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground"
        >
          {deptByCode.get(code) ?? code}
        </span>
      ))}
      {addable.length > 0 && (
        <FeederPicker
          sectionCode={section.section_code}
          departments={addable}
          selected={links}
          onFeedersChange={onLinksChange}
        >
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-all text-left",
              amber
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-input bg-background hover:bg-accent",
            )}
          >
            {links.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1">
                {links.map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center rounded-sm bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700"
                  >
                    {deptByCode.get(code) ?? code}
                  </span>
                ))}
                <span className="text-muted-foreground">edit</span>
              </span>
            ) : (
              <>
                {amber && <AlertCircle className="h-3.5 w-3.5" />}
                <span className="font-medium">
                  {lockedCodes.length > 0 ? "Add a department" : "Needs a source"}
                  {optional ? " (optional)" : ""}
                </span>
              </>
            )}
          </button>
        </FeederPicker>
      )}
    </div>
  )
}

function RemoveSection({
  cycleId,
  section,
}: {
  cycleId: string
  section: CycleReportSection
}) {
  const remove = useRemoveOptional(cycleId)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const isOptional = section.layer === "optional"
  const layerLabel = SECTION_LAYERS[section.layer]?.label ?? section.layer

  const onClick = () => {
    if (isOptional) {
      remove.mutate({ sectionCode: section.section_code })
    } else {
      setConfirmOpen(true)
    }
  }

  return (
    <>
      {remove.isPending && !confirmOpen ? (
        <span className="inline-flex h-7 shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Removing…
        </span>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground/50 opacity-0 group-hover:opacity-100 hover:text-destructive transition-opacity"
          onClick={onClick}
          disabled={remove.isPending}
          title={
            isOptional
              ? "Remove section"
              : `Remove ${layerLabel} section (requires confirmation)`
          }
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Remove this required section?"
        description={`${section.title} is normally required (${layerLabel}). Removing it may make the report non-compliant. You can add it back later if you change your mind.`}
        confirmLabel="Remove anyway"
        variant="destructive"
        isLoading={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync({
            sectionCode: section.section_code,
            force: true,
          })
          setConfirmOpen(false)
        }}
      />
    </>
  )
}
