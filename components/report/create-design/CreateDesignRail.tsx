"use client"

/**
 * The designer's left rail: every section, and the pages inside it.
 *
 * A fork of SectionList.tsx:37-149 rather than a reuse of it, and the visual
 * grammar is copied deliberately so the two read as one component. It is a
 * fork because the children are different things: SectionList's children are
 * the `###` headings in the markdown, while these are the page units the
 * chunker actually cut — which merges short tails and ignores headings that
 * would produce thin pages, so the two counts genuinely differ. Its child row
 * also has no status slot and takes `active` from the parent section, and it
 * takes a CycleReportSection, which carries neither eligibility nor a design.
 */

import {
  BookImage, Check, Circle, CircleAlert, CircleDot, ListTree, Loader2,
  TriangleAlert,
} from "lucide-react"
import type { DesignSection } from "@/lib/api/createDesign"
import { CUSTOM_TEMPLATE_KEY, SHOW_CUSTOM_TEMPLATES } from "@/lib/customTemplate"
import {
  LANDSCAPE_COVER_NAMES, LANDSCAPE_TOC_NAMES, pickedKey, type Orientation,
} from "@/lib/orientation"
import { isReportGeneratedSection } from "@/lib/section-filters"
import { cn } from "@/lib/utils"

import { TEMPLATE_NAMES } from "./TemplateMini"

export interface RailSelection {
  code: string
  unit: number
}

/** Mirrors TocDesignPanel's NAMES — the rail only needs the noun. */
/** Mirrors CoverDesignPanel's NAMES — the rail only needs the noun. */
const COVER_DESIGN_NAMES: Record<string, string> = {
  statement: "Statement",
  band: "Band",
  panel: "Panel",
  monolith: "Monolith",
}

const TOC_DESIGN_NAMES: Record<string, string> = {
  classic: "Classic",
  editorial: "Editorial",
  modular: "Modular",
  minimal: "Minimal",
  brand_band: "Brand Band",
}

/**
 * What the report-level Cover and Contents entries say is in use.
 *
 * `design` is the pick in the orientation on screen. A landscape report always
 * prints one of its designs (the default until another is picked), so the
 * caller passes the resolved key and "Not chosen" never shows there.
 */
function frontMatterName(
  design: string | null | undefined,
  names: Record<string, string>,
): string {
  if (!design) return "Not chosen"
  return names[design] ?? design
}

function sectionState(section: DesignSection, orientation: Orientation) {
  if (!section.eligible) return "skipped" as const
  if (!section.extracted) return "pending" as const
  if (section.stale) return "stale" as const
  const units = section.design?.units ?? []
  // Counted in the orientation on screen, so a section picked only in
  // portrait shows as undone while designing landscape.
  const chosen = units.filter((u) => pickedKey(u, orientation)).length
  if (chosen === 0) return "none" as const
  return chosen === units.length ? ("done" as const) : ("partial" as const)
}

function StatusIcon({ state, busy }: { state: string; busy: boolean }) {
  if (busy) return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-500" />
  if (state === "done")
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500">
        <Check className="h-2.5 w-2.5 text-white" />
      </span>
    )
  if (state === "partial") return <CircleDot className="h-4 w-4 shrink-0 text-amber-500" />
  if (state === "stale") return <TriangleAlert className="h-4 w-4 shrink-0 text-amber-500" />
  if (state === "failed") return <CircleAlert className="h-4 w-4 shrink-0 text-red-500" />
  return <Circle className="h-4 w-4 shrink-0 text-slate-300" />
}

/** One section's place in an "Apply to all" run, as the rail shows it. */
export interface ApplyBadge {
  /** waiting | working | done | needs_look | failed (lib/api/createDesign ApplyState). */
  state: string
  /** The words on the chip ("Fitting…", "Needs a look"). */
  text: string
}

/** The chip colours per run state: amber asks for a look, red says nothing changed. */
const APPLY_BADGE_TONES: Record<string, string> = {
  waiting: "bg-slate-100 text-slate-600",
  working: "bg-indigo-50 text-indigo-700",
  done: "bg-emerald-50 text-emerald-700",
  needs_look: "bg-amber-50 text-amber-800",
  failed: "bg-red-50 text-red-700",
}

export function CreateDesignRail({
  sections,
  selected,
  onSelect,
  busyCode,
  failed,
  onReExtract,
  coverActive,
  coverDesign,
  onSelectCover,
  tocActive,
  tocDesign,
  onSelectToc,
  orientation = "portrait",
  applyBadges,
}: {
  sections: DesignSection[]
  selected: RailSelection | null
  onSelect: (selection: RailSelection) => void
  busyCode?: string | null
  failed?: Record<string, string>
  onReExtract?: (sectionCode: string) => void
  /**
   * The contents page is a REPORT-level choice, so it sits above the section
   * list and stays out of RailSelection — giving it a made-up section_code
   * would put a section that does not exist into every lookup on this screen.
   */
  tocActive?: boolean
  /** The contents design in use in the orientation on screen. */
  tocDesign?: string | null
  onSelectToc?: () => void
  coverActive?: boolean
  /** The cover in use in the orientation on screen. */
  coverDesign?: string | null
  onSelectCover?: () => void
  /** Which set of picks the chips show; portrait unless switched. */
  orientation?: Orientation
  /** section code -> its chip in the latest "Apply to all" run (absent: no chip). */
  applyBadges?: Record<string, ApplyBadge>
}) {
  // The blueprint carries a contents section (code `toc`) whose content is a
  // placeholder — the exporters draw the real contents page themselves. It is
  // never eligible for the page designer, so it only ever showed here greyed
  // out as "Not laid out", a dead row under the Contents picker. Always
  // dropped, with the same check the plan and build pages use (the old
  // check looked for `table_of_contents`, a code no section has).
  const ordered = [...sections]
    .filter((s) => !isReportGeneratedSection(s))
    .sort((a, b) => a.order - b.order)
  const landscape = orientation === "landscape"
  const coverNames = landscape ? LANDSCAPE_COVER_NAMES : COVER_DESIGN_NAMES
  const tocNames = landscape ? LANDSCAPE_TOC_NAMES : TOC_DESIGN_NAMES
  return (
    <div className="space-y-0.5 p-3">
      {onSelectCover && (
        <button
          type="button"
          onClick={onSelectCover}
          className={cn(
            "mb-1 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition",
            coverActive ? "bg-indigo-50 text-indigo-900" : "hover:bg-slate-50",
          )}
        >
          <BookImage
            className={cn("h-4 w-4 shrink-0",
              coverActive ? "text-indigo-500" : "text-slate-400")}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">Cover</span>
            <span className="block truncate text-[11px] text-slate-500">
              {frontMatterName(coverDesign, coverNames)}
            </span>
          </span>
        </button>
      )}
      {onSelectToc && (
        <>
          <button
            type="button"
            onClick={onSelectToc}
            className={cn(
              "mb-1 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition",
              tocActive ? "bg-indigo-50 text-indigo-900" : "hover:bg-slate-50",
            )}
          >
            <ListTree
              className={cn(
                "h-4 w-4 shrink-0",
                tocActive ? "text-indigo-500" : "text-slate-400",
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">
                Contents page
              </span>
              <span className="block truncate text-[11px] text-slate-500">
                {frontMatterName(tocDesign, tocNames)}
              </span>
            </span>
          </button>
          <div className="mb-2 border-b" />
        </>
      )}
      {ordered.map((section) => {
        const units = section.design?.units ?? []
        const state = failed?.[section.section_code]
          ? "failed"
          : sectionState(section, orientation)
        const active = selected?.code === section.section_code
        const busy = busyCode === section.section_code
        const only = units[0]
        const picked = only ? pickedKey(only, orientation) : null
        // While custom templates are hidden, a saved custom pick shows no chip.
        const onlyPick = picked === CUSTOM_TEMPLATE_KEY && !SHOW_CUSTOM_TEMPLATES ? null : picked

        return (
          <div key={section.section_code}>
            <div
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 transition-colors",
                active ? "bg-slate-100" : "hover:bg-slate-50",
                !section.eligible && "opacity-60",
              )}
            >
              <span className="w-3.5 shrink-0" aria-hidden />

              <StatusIcon
                state={state}
                busy={busy || applyBadges?.[section.section_code]?.state === "working"}
              />

              <button
                type="button"
                disabled={!section.eligible}
                onClick={() => {
                  if (!section.eligible) return
                  onSelect({ code: section.section_code, unit: only?.index ?? 1 })
                }}
                title={section.ineligible_reason ?? undefined}
                className={cn(
                  "min-w-0 flex-1 truncate text-start text-sm font-semibold",
                  section.eligible ? "text-black" : "cursor-not-allowed text-slate-400",
                )}
              >
                {section.title}
              </button>

              {/* Its "Apply to all" state, unless a content problem below
                  needs the room (re-extract or retry come first). */}
              {section.eligible && state !== "stale" && state !== "failed" &&
                applyBadges?.[section.section_code] && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    APPLY_BADGE_TONES[applyBadges[section.section_code].state] ?? APPLY_BADGE_TONES.waiting,
                  )}
                >
                  {applyBadges[section.section_code].text}
                </span>
              )}

              {!section.eligible ? (
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                  Not laid out
                </span>
              ) : state === "stale" ? (
                <button
                  type="button"
                  onClick={() => onReExtract?.(section.section_code)}
                  className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 hover:bg-amber-100"
                >
                  Changed · re-extract
                </button>
              ) : state === "failed" ? (
                <button
                  type="button"
                  onClick={() => onReExtract?.(section.section_code)}
                  title={failed?.[section.section_code]}
                  className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-100"
                >
                  Retry
                </button>
              ) : onlyPick ? (
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  {TEMPLATE_NAMES[onlyPick] ?? onlyPick}
                </span>
              ) : only && orientation === "landscape" ? (
                // Not an error: an unpicked landscape section still prints,
                // in the plain two-column layout. Muted to say "nothing chosen
                // yet" rather than "something is wrong".
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                  Plain layout
                </span>
              ) : null}
            </div>

            {/* No child rows. A section is ONE design now, and the sheets it
                runs to are shown in the panel on the right — the rail used to
                list "parts" that looked like sheets but were not, which is the
                confusion this removal exists to end. */}
          </div>
        )
      })}
    </div>
  )
}
