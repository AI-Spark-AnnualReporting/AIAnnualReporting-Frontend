"use client"

/**
 * The design options' building blocks, shared by the options panel
 * (StudioOptions, the panel's default since 2026-12-17) and the AI chat
 * (StudioChat): a step's frame, one part's option cards, the style
 * directions, and the options of the piece selected on the website.
 *
 * Plan: Centriton/.claude/plans/digital-report-templates.md
 */

import { ArrowDown, ArrowUp, X, type LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import type { DesignCatalogue, DesignPartKey, DesignRepair, SceneInfo, SiteDesign } from "@/lib/api/digitalReport"
import { variantDescription, variantName } from "@/lib/digitalReport"
import {
  findPart, matchingDirection, optionName, partsForTarget, siteWideNote, targetTitle, type StudioTarget,
} from "@/lib/digitalReportStudio"
import { cn } from "@/lib/utils"

import { BlockLookVisual } from "./BlockLookVisual"
import { DirectionVisual } from "./DirectionVisual"
import { OptionGrid, type OptionCardItem } from "./OptionCard"
import { OptionVisual } from "./OptionVisual"
import styles from "./studio.module.css"

/** What the option pieces need (the options panel and the chat both have it). */
export interface OptionPartsProps {
  catalogue: DesignCatalogue | null
  design: SiteDesign | null
  repairs: DesignRepair[]
  scenes: Record<string, SceneInfo>
  target: StudioTarget | null
  /** Something is being made: block edits wait. */
  busy: boolean
  /** Design options wait (they stay open while the website updates from an earlier option). */
  designBusy: boolean
  hasWebsite: boolean
  /** The option parts the website's template offers (undefined: every part). */
  allowedParts?: DesignPartKey[]
  onChooseDirection: (key: string) => void
  onChooseOption: (part: DesignPartKey, option: string) => void
  /** The option card the PM is looking at (null when they look away): tried on the website. */
  onPreviewOption: (part: DesignPartKey, option: string | null) => void
  onChooseLook: (sceneId: string, look: string) => void
  onMove: (sceneId: string, direction: "up" | "down") => void
  onClearTarget: () => void
}

/** The frame of a live step: a title, one line, the content, an optional close. */
export function StepCard({ title, detail, eyebrow, onClose, children }: {
  title: string; detail?: string; eyebrow?: string; onClose?: () => void; children: ReactNode
}) {
  return (
    <section aria-label={title} className={styles.enter}>
      <header className="mb-2.5 flex items-start gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{eyebrow}</p>}
          <h3 className="text-[14.5px] font-semibold leading-tight tracking-[-0.01em] text-slate-900">{title}</h3>
          {detail && <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500">{detail}</p>}
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={`Close ${title}`}
                  className={cn(styles.press, "grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700")}>
            <X className="h-4 w-4" />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

/** One part's option cards (marking the current one, and any fallback the site shows). */
export function PartOptions({ props, part }: { props: OptionPartsProps; part: DesignPartKey }) {
  const found = findPart(props.catalogue, part)
  if (!found || !props.design) return null
  const repair = props.repairs.find((item) => item.part === part)
  const items: OptionCardItem[] = found.options.map((option) => ({
    key: option.key,
    name: option.name,
    line: option.line,
    visual: <OptionVisual part={part} option={option.key} />,
    note: repair && repair.chosen === option.key
      ? `Shown as ${optionName(props.catalogue, part, repair.shown)} for now: ${repair.reason}`
      : undefined,
  }))
  return (
    <OptionGrid label={found.name} items={items} selected={props.design[part]}
                onChoose={(option) => props.onChooseOption(part, option)} disabled={props.designBusy || !props.hasWebsite}
                onPreview={(option) => props.onPreviewOption(part, option)} />
  )
}

/** The style directions as cards, each a tiny website in that style. */
export function DirectionGrid({ props }: { props: OptionPartsProps }) {
  const directions = props.catalogue?.directions ?? []
  if (directions.length === 0) return null
  const items: OptionCardItem[] = directions.map((direction) => ({
    key: direction.key,
    name: direction.name,
    line: direction.line,
    visual: <DirectionVisual design={direction.design} />,
  }))
  return (
    <OptionGrid label="Style" items={items} selected={matchingDirection(props.catalogue, props.design)}
                onChoose={props.onChooseDirection} disabled={props.designBusy} tall />
  )
}

/** The options of the piece the PM selected on the page. */
export function TargetStep({ props }: { props: OptionPartsProps }) {
  const { target, scenes } = props
  if (!target) return null
  const title = targetTitle(target, scenes)
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  // Only the parts this template offers (Minimal has no cover or opener parts, for example).
  const parts = partsForTarget(target, scenes).filter((part) => !props.allowedParts || props.allowedParts.includes(part))
  return (
    <StepCard key={target.value} eyebrow="Selected" title={title} detail={scene?.label} onClose={props.onClearTarget}>
      {scene && target.sceneId && scene.variants.length > 1 && (
        <div className="mb-3">
          <p className="mb-1.5 px-0.5 text-[12px] font-semibold text-slate-500">Look of this block</p>
          <OptionGrid
            label="Look of this block"
            items={scene.variants.map((look) => ({ key: look, name: variantName(scene.type, look), line: variantDescription(scene.type, look),
              visual: <BlockLookVisual type={scene.type} look={look} /> }))}
            selected={scene.variant}
            onChoose={(look) => props.onChooseLook(target.sceneId as string, look)}
            disabled={props.busy}
          />
        </div>
      )}
      {scene && target.sceneId && !scene.fixed_order && (scene.can_move_up || scene.can_move_down) && (
        <div className="mb-3 flex gap-2">
          <MoveButton label="Move up" icon={ArrowUp} disabled={props.busy || !scene.can_move_up}
                      onClick={() => props.onMove(target.sceneId as string, "up")} />
          <MoveButton label="Move down" icon={ArrowDown} disabled={props.busy || !scene.can_move_down}
                      onClick={() => props.onMove(target.sceneId as string, "down")} />
        </div>
      )}
      {parts.map((part) => {
        const found = findPart(props.catalogue, part)
        if (!found) return null
        return (
          <div key={part} className="mb-3 last:mb-0">
            <p className="px-0.5 text-[12px] font-semibold text-slate-500">{found.name}</p>
            <p className="mb-1.5 px-0.5 text-[11.5px] leading-snug text-slate-400">{siteWideNote(found)}</p>
            <PartOptions props={props} part={part} />
          </div>
        )
      })}
    </StepCard>
  )
}

/** Move up / Move down. */
export function MoveButton({ label, icon: Icon, disabled, onClick }: { label: string; icon: LucideIcon; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
            className={cn(styles.press, "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white text-[12.5px] font-semibold text-slate-700 hover:border-slate-300 disabled:opacity-40")}>
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  )
}
