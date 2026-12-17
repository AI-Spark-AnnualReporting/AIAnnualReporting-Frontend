"use client"

/**
 * The design panel (2026-12-17): the right side of the studio by default.
 *
 * No chat here: the template in use (with Switch template), then either the
 * options of the piece selected on the website (Select), or every option of
 * the template grouped (Look, Colour, Pages, Navigation, Details), each part
 * a row that opens to its option cards. Only the parts the template offers
 * are shown. At the bottom, "Create your own template" opens the AI designer
 * (the chat) for a design made from the PM's own words.
 *
 * Plan: Centriton/.claude/plans/digital-report-templates.md
 */

import { ChevronDown, LayoutTemplate, Palette, RotateCcw, Sparkles } from "lucide-react"
import { useState } from "react"

import type { DesignPartKey, WebsiteTemplate } from "@/lib/api/digitalReport"
import { TOPIC_GROUPS, findPart, matchingDirection, optionName } from "@/lib/digitalReportStudio"
import { cn } from "@/lib/utils"

import { DirectionGrid, PartOptions, TargetStep, type OptionPartsProps } from "./StudioOptionParts"
import styles from "./studio.module.css"

interface StudioOptionsProps extends OptionPartsProps {
  /** The template the website uses. */
  template: WebsiteTemplate | null
  onSwitchTemplate: () => void
  /** Open the AI designer (the chat). */
  onCreateOwn: () => void
  /** Why the AI designer can't be used now (no AI credits), or null. */
  createBlockedReason: string | null
  /** An AI design is on the website (the button then reads "Edit your own template"). */
  hasAiDesign: boolean
  canUndo: boolean
  onUndo: () => void
  /** A part's row was opened: the website brings a piece of that part into view. */
  onOpenPart: (part: DesignPartKey) => void
}

/** What a part row's header says it is set to. */
function currentChoice(props: StudioOptionsProps, part: DesignPartKey | "styles"): string {
  if (part === "styles") {
    const key = matchingDirection(props.catalogue, props.design)
    return props.catalogue?.directions.find((direction) => direction.key === key)?.name ?? "Your own mix"
  }
  return props.design ? optionName(props.catalogue, part, props.design[part]) : ""
}

/**
 * The panel.
 *
 * @param props see StudioOptionsProps
 */
export function StudioOptions(props: StudioOptionsProps) {
  const allowed = props.allowedParts
  const groups = TOPIC_GROUPS
    .map((group) => ({ ...group, parts: group.parts.filter((part) => !allowed || allowed.includes(part)) }))
    .filter((group) => group.parts.length > 0)
  // The fourteen style directions set Showcase's own parts too: offered there only.
  const showStyles = props.template?.key !== "minimal" && (props.catalogue?.directions.length ?? 0) > 0
  const [groupLabel, setGroupLabel] = useState(groups[0]?.label ?? "")
  const [openPart, setOpenPart] = useState<DesignPartKey | "styles" | null>(null)
  const group = groups.find((candidate) => candidate.label === groupLabel) ?? groups[0]
  const rows: (DesignPartKey | "styles")[] = [
    ...(showStyles && group && group.label === groups[0].label ? ["styles" as const] : []),
    ...(group?.parts ?? []),
  ]

  function toggle(part: DesignPartKey | "styles") {
    const next = openPart === part ? null : part
    setOpenPart(next)
    if (next && next !== "styles") props.onOpenPart(next)
  }

  return (
    // Fills what the panel's header leaves (a column item, not 100% of the panel): the options
    // scroll, "Create your own template" stays at the bottom.
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3">
        <section aria-label="Template" className="mb-3 flex items-center gap-3 rounded-[14px] border border-slate-200 bg-white p-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-slate-100 text-slate-600">
            <LayoutTemplate className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Template</p>
            <p className="truncate text-[14px] font-semibold text-slate-900">{props.template?.name ?? "Showcase"}</p>
          </div>
          {props.canUndo && (
            <button type="button" onClick={props.onUndo} disabled={props.designBusy}
                    className={cn(styles.press, "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40")}>
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          )}
          <button type="button" onClick={props.onSwitchTemplate} disabled={props.busy}
                  className={cn(styles.press, "shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-40")}>
            Switch template
          </button>
        </section>

        {props.target ? (
          <TargetStep props={props} />
        ) : (
          <>
            <div role="group" aria-label="Option groups" className="mb-2 flex w-full items-center gap-0.5 rounded-full bg-slate-100 p-0.5">
              {groups.map((candidate) => {
                const current = candidate.label === group?.label
                return (
                  <button key={candidate.label} type="button" aria-pressed={current}
                          onClick={() => {
                            setGroupLabel(candidate.label)
                            setOpenPart(null)
                          }}
                          className={cn(
                            styles.press,
                            "h-7 min-w-0 flex-auto truncate rounded-full px-2 text-[11.5px] font-semibold transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                            current ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5" : "text-slate-500 hover:text-slate-800",
                          )}>
                    {candidate.label}
                  </button>
                )
              })}
            </div>
            {!props.hasWebsite && (
              <p className="mb-2 px-1 text-[12px] text-slate-500">The options open once your website is ready.</p>
            )}
            <ul aria-label={`${group?.label ?? ""} options`} className="divide-y divide-slate-200/80 overflow-hidden rounded-[14px] border border-slate-200 bg-white">
              {rows.map((part) => {
                const open = openPart === part
                const found = part === "styles" ? null : findPart(props.catalogue, part)
                const name = part === "styles" ? "Style" : found?.name ?? part
                return (
                  <li key={part}>
                    <button type="button" onClick={() => toggle(part)} aria-expanded={open} disabled={!props.hasWebsite}
                            className={cn(styles.press, "flex w-full items-center gap-3 px-3 py-2.5 text-start hover:bg-slate-50 disabled:opacity-50",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40")}>
                      {part === "styles" && <Palette className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800">{name}</span>
                      <span className="min-w-0 max-w-[45%] truncate text-[12px] text-slate-500">{currentChoice(props, part)}</span>
                      <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
                    </button>
                    {open && (
                      <div className="border-t border-slate-100 bg-slate-50/60 px-3 pb-3 pt-2">
                        {found?.about && <p className="mb-2 text-[12px] leading-snug text-slate-500">{found.about}</p>}
                        {part === "styles" ? <DirectionGrid props={props} /> : <PartOptions props={props} part={part} />}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="mt-2 px-1 text-[11.5px] leading-snug text-slate-400">
              Tip: press Select under the website and click a piece to see only its options.
            </p>
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-slate-200/80 bg-white px-3 pb-3 pt-3">
        <button type="button" onClick={props.onCreateOwn} disabled={props.createBlockedReason !== null || !props.hasWebsite}
                className={cn(styles.press, styles.card,
                  "flex w-full items-center gap-3 rounded-[14px] bg-gradient-to-br from-brand to-[#6a4ff0] p-3 text-start text-white shadow-[0_8px_24px_-12px_rgb(64_64_200/0.8)]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50")}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/15"><Sparkles className="h-4 w-4" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold tracking-[-0.01em]">
              {props.hasAiDesign ? "Edit your own template" : "Create your own template"}
            </span>
            <span className="mt-0.5 block text-[12px] leading-snug text-white/80">
              Describe the look you want and the AI designs it. Uses AI credits.
            </span>
          </span>
        </button>
        {props.createBlockedReason && <p className="mt-2 px-1 text-[12px] text-amber-700">{props.createBlockedReason}</p>}
      </div>
    </div>
  )
}
