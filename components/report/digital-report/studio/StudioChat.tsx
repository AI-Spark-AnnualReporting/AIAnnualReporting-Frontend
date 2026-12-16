"use client"

/**
 * The design studio's conversation: a guided chat, not a prompt box.
 *
 * - The log: what the PM chose or asked, and what changed (as chips, with
 *   Undo on the newest change).
 * - The live step, in its own tray between the log and the dock: the next
 *   brief question, the start choice (Suggest a design / the standard
 *   design), a topic's option cards, or the options of the piece the PM
 *   selected on the page. The tray scrolls on its own, so the log always
 *   shows its newest line (and its Undo) while the options stay in reach.
 * - The dock: the selected piece (impossible to miss), the twelve topics,
 *   and one short line for a typed request (200 characters, AI credits).
 *
 * The log is a polite live region, so new replies are read out.
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import {
  ArrowDown, ArrowUp, BarChart3, Compass, Crosshair, Globe, Heart, Hexagon, Moon, Palette, Quote,
  RotateCcw, Sparkles, Sun, TrendingUp, Users, Waves, X, Zap, type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react"

import type {
  BriefQuestion, DesignBrief, DesignCatalogue, DesignPartKey, DesignRepair, SceneInfo, SiteDesign,
} from "@/lib/api/digitalReport"
import { variantDescription, variantName } from "@/lib/digitalReport"
import {
  MAX_MESSAGE_CHARS, TOPIC_GROUPS, counterText, shownGroupLabel, type GroupChoice, findPart, matchingDirection, messageProblem, optionName, partsForTarget,
  placeholderFor, questionProgress, siteWideNote, styleName, targetTitle, tidyMessage, type StudioTarget,
} from "@/lib/digitalReportStudio"
import { cn } from "@/lib/utils"

import { BlockLookVisual } from "./BlockLookVisual"
import { DirectionVisual } from "./DirectionVisual"
import { OptionGrid, type OptionCardItem } from "./OptionCard"
import { OptionVisual } from "./OptionVisual"
import styles from "./studio.module.css"

/** One line of the conversation. */
export type ChatEntry =
  | { id: number; who: "assistant"; kind: "text"; text: string; chips?: string[]; topics?: DesignPartKey[] }
  | { id: number; who: "pm"; kind: "text"; text: string }
  | { id: number; who: "assistant"; kind: "changes"; text: string; chips: string[]; undoId: number | null;
      topics?: DesignPartKey[] }
  | { id: number; who: "assistant"; kind: "cannot"; text: string; suggestions: DesignPartKey[] }
  | { id: number; who: "assistant"; kind: "error"; text: string }

/** The live step at the end of the conversation. */
export type ChatStep =
  | { kind: "question"; question: BriefQuestion }
  | { kind: "start" }
  | { kind: "styles" }
  | { kind: "topic"; part: DesignPartKey }
  | { kind: "target" }
  | { kind: "none" }

interface StudioChatProps {
  catalogue: DesignCatalogue | null
  design: SiteDesign | null
  brief: DesignBrief
  repairs: DesignRepair[]
  entries: ChatEntry[]
  step: ChatStep
  /** The newest change Undo would take back (its line shows the Undo link), or null. */
  topUndoId: number | null
  scenes: Record<string, SceneInfo>
  target: StudioTarget | null
  /** Something is being made: block edits, questions and starts wait. */
  busy: boolean
  /** Design options wait (they stay open while the website updates from an earlier option). */
  designBusy: boolean
  /** The assistant is answering. */
  thinking: boolean
  /** Why typed requests are off (no credits), or null. */
  chatBlockedReason: string | null
  /** Why Suggest a design is off (no credits), or null. */
  suggestBlockedReason: string | null
  hasWebsite: boolean
  message: string
  onMessageChange: (text: string) => void
  onSend: () => void
  onAnswer: (question: BriefQuestion["key"], answer: string) => void
  onSkipQuestions: () => void
  onSuggest: () => void
  onStandard: () => void
  onOpenTopic: (part: DesignPartKey | null) => void
  /** Open the style directions (or close them with false). */
  onOpenStyles: (open: boolean) => void
  /** One style direction, every part at once. */
  onChooseDirection: (key: string) => void
  onChooseOption: (part: DesignPartKey, option: string) => void
  /** The option card the PM is looking at (null when they look away): tried on the website. */
  onPreviewOption: (part: DesignPartKey, option: string | null) => void
  onChooseLook: (sceneId: string, look: string) => void
  onMove: (sceneId: string, direction: "up" | "down") => void
  onClearTarget: () => void
  onUndo: () => void
}

/** The brief answers' icons. */
const ANSWER_ICONS: Record<string, LucideIcon> = {
  calm: Waves, bold: Zap, warm: Heart, modern: Hexagon,
  investors: TrendingUp, people: Users, public: Globe,
  numbers: BarChart3, stories: Quote, strategy: Compass,
  light: Sun, rich: Palette, dark: Moon,
}

/**
 * The conversation, its live step and the dock.
 *
 * @param props see StudioChatProps
 */
export function StudioChat(props: StudioChatProps) {
  const { entries, step, thinking } = props
  const log = useRef<HTMLDivElement>(null)

  // The tray starts over (at its top) whenever a different step opens.
  const stepKey = step.kind === "topic" ? `topic-${step.part}`
    : step.kind === "question" ? `q-${step.question.key}`
      : step.kind === "target" ? `target-${props.target?.value ?? ""}`
        : step.kind

  // Follow the conversation: a new line, or the tray changing size, keeps the newest line in view.
  useEffect(() => {
    const element = log.current
    if (!element) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    element.scrollTo({ top: element.scrollHeight, behavior: reduce ? "auto" : "smooth" })
  }, [entries.length, stepKey, thinking])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={log} className="min-h-[88px] flex-1 overflow-y-auto px-4 pb-4 pt-3">
        <div role="log" aria-live="polite" aria-label="Design conversation" className="flex flex-col gap-3">
          {entries.map((entry) => (
            <ChatLine key={entry.id} entry={entry} props={props} />
          ))}
          {thinking && (
            <AssistantRow>
              <span className={cn(styles.dots, "inline-flex items-center py-1.5 text-slate-400")} aria-label="Thinking">
                <span /><span /><span />
              </span>
            </AssistantRow>
          )}
        </div>
      </div>
      {step.kind !== "none" && (
        <div key={stepKey} className="max-h-[min(56vh,480px)] shrink-0 overflow-y-auto border-t border-slate-200/80 bg-slate-50/70 px-3 pb-3 pt-3">
          <StepView props={props} />
        </div>
      )}
      <Dock props={props} />
    </div>
  )
}

/** The assistant's avatar and its line. */
function AssistantRow({ children }: { children: ReactNode }) {
  return (
    <div className={cn(styles.enter, "flex items-start gap-2.5")}>
      <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand to-[#7a5af8] text-white shadow-sm">
        <Sparkles className="h-3 w-3" />
      </span>
      <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed tracking-[0.003em] text-slate-700">{children}</div>
    </div>
  )
}

/** Small grey chips (the changes, a design summary). */
function Chips({ chips }: { chips: string[] }) {
  if (chips.length === 0) return null
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <li key={chip} className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-700">{chip}</li>
      ))}
    </ul>
  )
}

/** One line of the log. */
function ChatLine({ entry, props }: { entry: ChatEntry; props: StudioChatProps }) {
  if (entry.who === "pm") {
    return (
      <div className={cn(styles.enter, "flex justify-end")}>
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[18px] rounded-ee-[6px] bg-slate-900 px-3.5 py-2 text-[13.5px] leading-snug text-white" dir="auto">
          {entry.text}
        </p>
      </div>
    )
  }
  if (entry.kind === "error") {
    return (
      <AssistantRow>
        <p className="text-red-700">{entry.text}</p>
      </AssistantRow>
    )
  }
  if (entry.kind === "cannot") {
    return (
      <AssistantRow>
        <p className="text-slate-700">{entry.text}</p>
        {entry.suggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {entry.suggestions.map((part) => (
              <TopicChip key={part} label={findPart(props.catalogue, part)?.name ?? part} active={false}
                         onClick={() => props.onOpenTopic(part)} disabled={!props.hasWebsite} />
            ))}
          </div>
        )}
      </AssistantRow>
    )
  }
  const canUndo = entry.kind === "changes" && entry.undoId !== null && entry.undoId === props.topUndoId
  const topics = entry.topics ?? []
  return (
    <AssistantRow>
      {entry.text && <p className="break-words">{entry.text}</p>}
      <Chips chips={entry.chips ?? []} />
      {topics.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {topics.map((part) => (
            <TopicChip key={part} label={findPart(props.catalogue, part)?.name ?? part} active={false}
                       onClick={() => props.onOpenTopic(part)} disabled={!props.hasWebsite} />
          ))}
        </div>
      )}
      {canUndo && (
        <button type="button" onClick={props.onUndo} disabled={props.designBusy}
                className={cn(styles.press, "mt-1.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[12.5px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-40")}>
          <RotateCcw className="h-3 w-3" />
          Undo
        </button>
      )}
    </AssistantRow>
  )
}

/** The live step at the end of the log. */
function StepView({ props }: { props: StudioChatProps }) {
  const { step, catalogue } = props
  if (step.kind === "none") return null
  if (step.kind === "question") return <QuestionStep props={props} question={step.question} />
  if (step.kind === "start") return <StartStep props={props} />
  if (step.kind === "target") return <TargetStep props={props} />
  if (step.kind === "styles") {
    return (
      <StepCard title="Style" detail={`Six designed starting points. Now: ${styleName(catalogue, props.design)}.`}
                onClose={() => props.onOpenStyles(false)}>
        <DirectionGrid props={props} />
      </StepCard>
    )
  }
  const part = findPart(catalogue, step.part)
  if (!part) return null
  return (
    <StepCard key={part.key} title={part.name} detail={part.about} onClose={() => props.onOpenTopic(null)}>
      <PartOptions props={props} part={part.key} />
    </StepCard>
  )
}

/** The frame of a live step: a title, one line, the content, an optional close. */
function StepCard({ title, detail, eyebrow, onClose, children }: {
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
function PartOptions({ props, part }: { props: StudioChatProps; part: DesignPartKey }) {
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
function DirectionGrid({ props }: { props: StudioChatProps }) {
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

/** One of the four questions of the first visit. */
function QuestionStep({ props, question }: { props: StudioChatProps; question: BriefQuestion }) {
  const items: OptionCardItem[] = question.answers.map((answer) => {
    const Icon = ANSWER_ICONS[answer.key] ?? Sparkles
    return { key: answer.key, name: answer.name, line: answer.line, visual: <Icon className="h-4 w-4" /> }
  })
  return (
    <StepCard key={question.key} eyebrow={questionProgress(props.catalogue, props.brief)} title={question.question}>
      <OptionGrid label={question.question} items={items} selected={props.brief[question.key] ?? null}
                  onChoose={(answer) => props.onAnswer(question.key, answer)} look="icon" disabled={props.busy} />
      <button type="button" onClick={props.onSkipQuestions}
              className={cn(styles.press, "mt-2.5 rounded-full px-2 py-1 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-200/60 hover:text-slate-800")}>
        Skip the questions
      </button>
    </StepCard>
  )
}

/** Suggest a design, or start from the standard one. */
function StartStep({ props }: { props: StudioChatProps }) {
  return (
    <StepCard title="How would you like to start?">
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={props.onSuggest}
          disabled={props.busy || props.suggestBlockedReason !== null}
          className={cn(
            styles.press, styles.card,
            "group flex items-start gap-3 rounded-[14px] bg-gradient-to-br from-brand to-[#6a4ff0] p-3.5 text-start text-white shadow-[0_8px_24px_-12px_rgb(64_64_200/0.8)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          )}
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-white/15"><Sparkles className="h-4 w-4" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold tracking-[-0.01em]">Suggest a design</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-white/80">
              The AI picks fonts, colours, layouts and every block&apos;s look from your answers. Uses AI credits.
            </span>
          </span>
        </button>
        {props.suggestBlockedReason && <p className="px-1 text-[12px] text-amber-700">{props.suggestBlockedReason}</p>}
        <button
          type="button"
          onClick={props.onStandard}
          disabled={props.busy}
          className={cn(
            styles.press, styles.card,
            "flex items-start gap-3 rounded-[14px] border border-slate-200 bg-white p-3.5 text-start hover:border-slate-300",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50",
          )}
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-slate-100 text-slate-600"><Palette className="h-4 w-4" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold tracking-[-0.01em] text-slate-900">Start from the standard design</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">Clean and simple. No AI. Change anything afterwards.</span>
          </span>
        </button>
      </div>
      {(props.catalogue?.directions.length ?? 0) > 0 && (
        <div className="mt-4">
          <p className="mb-2 flex items-center gap-2 px-0.5 text-[12px] font-semibold text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            Or choose a style yourself
            <span className="h-px flex-1 bg-slate-200" />
          </p>
          <DirectionGrid props={{ ...props, designBusy: props.busy }} />
        </div>
      )}
    </StepCard>
  )
}

/** The options of the piece the PM selected on the page. */
function TargetStep({ props }: { props: StudioChatProps }) {
  const { target, scenes } = props
  if (!target) return null
  const title = targetTitle(target, scenes)
  const scene = target.sceneId ? scenes[target.sceneId] : undefined
  const parts = partsForTarget(target, scenes)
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
function MoveButton({ label, icon: Icon, disabled, onClick }: { label: string; icon: LucideIcon; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
            className={cn(styles.press, "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white text-[12.5px] font-semibold text-slate-700 hover:border-slate-300 disabled:opacity-40")}>
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  )
}

/** A topic chip. */
function TopicChip({ label, active, onClick, disabled, icon }: {
  label: string; active: boolean; onClick: () => void; disabled: boolean; icon?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        styles.press,
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold tracking-[0.005em]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-40",
        active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
      )}
    >
      {icon}
      {label}
    </button>
  )
}

/** The dock: the selected piece, the topics and the short-request box. */
function Dock({ props }: { props: StudioChatProps }) {
  const { catalogue, step, target, scenes, message, chatBlockedReason, hasWebsite, busy, thinking } = props
  const input = useRef<HTMLTextAreaElement>(null)
  const counter = counterText(message)
  const tooLong = tidyMessage(message).length > MAX_MESSAGE_CHARS
  const canSend = hasWebsite && !busy && !thinking && chatBlockedReason === null && messageProblem(message) === null
  // The topic row shows one group at a time (29 topics in one row were too many to scan).
  const [groupChoice, setGroupChoice] = useState<GroupChoice | null>(null)
  const openPart = step.kind === "topic" ? step.part : null
  const shownGroup = shownGroupLabel(groupChoice, openPart)
  const group = TOPIC_GROUPS.find((candidate) => candidate.label === shownGroup) ?? TOPIC_GROUPS[0]

  // The box grows with the text, up to four lines.
  useEffect(() => {
    const element = input.current
    if (!element) return
    element.style.height = "auto"
    element.style.height = `${Math.min(element.scrollHeight, 96)}px`
  }, [message])

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (canSend) props.onSend()
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <div className="shrink-0 border-t border-slate-200/80 bg-white px-3 pb-3 pt-2.5">
      {target && (
        <div className={cn(styles.target, "mb-2 flex items-center gap-2 rounded-[14px] bg-brand/[0.08] py-1.5 pe-1.5 ps-2.5 ring-1 ring-brand/40")}>
          <Crosshair aria-hidden className="h-4 w-4 shrink-0 text-brand" />
          <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-brand-strong">
            <span className="font-medium text-brand/80">Selected: </span>
            {targetTitle(target, scenes)}
          </p>
          <button type="button" onClick={props.onClearTarget} aria-label="Clear the selection"
                  className={cn(styles.press, "grid h-6 w-6 shrink-0 place-items-center rounded-full text-brand hover:bg-brand/15")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {hasWebsite && catalogue && (
        <div role="group" aria-label="Topic groups" className="mb-1.5 flex w-full items-center gap-0.5 rounded-full bg-slate-100 p-0.5">
          {TOPIC_GROUPS.map((candidate) => {
            const current = candidate.label === group.label
            return (
              <button key={candidate.label} type="button" aria-pressed={current}
                      onClick={() => setGroupChoice({ label: candidate.label, openPart })}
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
      )}

      {hasWebsite && catalogue && (
        <div role="toolbar" aria-label="Design topics" className={cn(styles.topicRow, "-mx-3 mb-2 flex items-center gap-1.5 overflow-x-auto px-3 pb-0.5")}>
          <TopicChip label="Suggest a design" active={false} onClick={props.onSuggest}
                     disabled={busy || props.suggestBlockedReason !== null} icon={<Sparkles className="h-3.5 w-3.5 text-brand" />} />
          {catalogue.directions.length > 0 && (
            <TopicChip label="Style" active={step.kind === "styles"} onClick={() => props.onOpenStyles(step.kind !== "styles")}
                       disabled={props.designBusy} icon={<Palette className="h-3.5 w-3.5" />} />
          )}
          <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />
          {group.parts.map((key) => {
            const part = findPart(catalogue, key)
            if (!part) return null
            const active = step.kind === "topic" && step.part === key
            return (
              <TopicChip key={key} label={part.name} active={active}
                         onClick={() => props.onOpenTopic(active ? null : key)} disabled={props.designBusy} />
            )
          })}
        </div>
      )}

      <form onSubmit={submit} className={cn(
        "flex items-end gap-2 rounded-[18px] border bg-white py-1.5 pe-1.5 ps-3.5 transition-colors",
        "focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/15",
        tooLong ? "border-red-300" : "border-slate-200",
      )}>
        <label htmlFor="studio-request" className="sr-only">A short request for the design assistant</label>
        <textarea
          id="studio-request"
          ref={input}
          rows={1}
          value={message}
          onChange={(event) => props.onMessageChange(event.target.value)}
          onKeyDown={handleKey}
          disabled={!hasWebsite || chatBlockedReason !== null}
          placeholder={hasWebsite ? placeholderFor(target, scenes) : "Answer the questions above to begin"}
          dir="auto"
          aria-describedby="studio-request-help"
          className="max-h-24 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send the request"
          className={cn(
            styles.press,
            "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-white shadow-sm",
            "hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-1",
            "disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none",
          )}
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
        </button>
      </form>
      <p id="studio-request-help" className="mt-1.5 flex items-center gap-2 px-1 text-[11.5px] text-slate-400">
        <span className={cn("min-w-0 flex-1 truncate", chatBlockedReason && "text-amber-700")}>
          {chatBlockedReason ?? (tooLong ? `Keep it to ${MAX_MESSAGE_CHARS} characters.` : "Short requests about the look. Each one uses AI credits.")}
        </span>
        {counter && <span className={cn("shrink-0 tabular-nums", tooLong ? "font-semibold text-red-600" : "text-slate-500")}>{counter}</span>}
      </p>
    </div>
  )
}
