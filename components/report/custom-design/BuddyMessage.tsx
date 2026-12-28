"use client"

/**
 * Design Buddy's side of the chat: its messages (thinking, words typing in, done,
 * or failed with Try again), the one suggested next step as buttons, the small
 * "Meet your team" card of a first welcome, and the person's pressed buttons.
 *
 * Every wait moves: Buddy bobs and "Thinking…" shimmers until the words come;
 * when the server says the AI is slow, the line says so. Only the server says a
 * reply failed (master plan §0.4).
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §3, §7, §11
 */

import { Check, RotateCcw } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"

import type { BuddyButton } from "@/lib/api/customDesign"
import type { ChatMessage } from "@/lib/designChat"
import { cn } from "@/lib/utils"

import { BuddyMascot } from "./BuddyMascot"
import styles from "./custom-design.module.css"

/** How fast Buddy's words type in, at least; it speeds up when it falls behind what has arrived. */
const LETTERS_PER_SECOND = 75

interface BuddyMessageProps {
  message: ChatMessage
  /** Its buttons can be pressed (it is the newest message). */
  live: boolean
  /** The words type in (it arrived while the chat was open). */
  animate: boolean
  pressing: string | null
  problem: string | null
  onAction: (button: BuddyButton & { text?: string }) => void
  onRetry: () => void
}

/** One of Buddy's messages. */
export function BuddyMessage({ message, live, animate, pressing, problem, onAction, onRetry }: BuddyMessageProps) {
  const working = message.status !== "done" && message.status !== "failed"
  const typed = useTypedText(message.text, animate)
  const failed = message.status === "failed"
  const suggestion = message.status === "done" ? message.suggestion : undefined
  const draft = suggestion && (suggestion.action === "save_brief" || suggestion.action === "save_answer") ? suggestion.text : undefined
  return (
    <li className={cn(styles.buddyIn, "flex items-start gap-2.5")}>
      <BuddyMascot size={26} thinking={working} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="sr-only">Design Buddy said:</p>
        {working && !message.text && <Working slow={Boolean(message.slow)} />}
        {typed && (
          <p dir="auto" className="whitespace-pre-wrap text-[14px] leading-[1.55] text-slate-800 [overflow-wrap:anywhere]">{typed}</p>
        )}
        {working && message.text && message.slow && <p className={cn(styles.shimmer, "mt-1 text-[12px]")}>Still working on it…</p>}
        {failed && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13.5px] leading-[1.5] text-slate-600">I couldn&apos;t answer that just now.</p>
            <QuietButton onClick={onRetry}><RotateCcw aria-hidden className="h-3 w-3" />Try again</QuietButton>
          </div>
        )}
        {message.status === "done" && message.cards?.includes("meet_team") && <MeetTheTeam />}
        {draft && <DraftCard text={draft} kind={suggestion?.action === "save_brief" ? "brief" : "answer"} />}
        {suggestion && live && typed === message.text && (
          <div className={cn(styles.buddyIn, "mt-2.5 flex flex-wrap items-center gap-2")}>
            <MainButton busy={pressing === suggestion.action} disabled={pressing !== null}
              onClick={() => onAction({ action: suggestion.action, label: suggestion.label, row: suggestion.row, text: suggestion.text })}>
              {suggestion.label}
            </MainButton>
            {suggestion.second && (
              <QuietButton disabled={pressing !== null} onClick={() => suggestion.second && onAction(suggestion.second)}>
                {pressing === suggestion.second.action ? "One moment…" : suggestion.second.label}
              </QuietButton>
            )}
          </div>
        )}
        {problem && live && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{problem}</p>}
      </div>
    </li>
  )
}

/** Buddy is on it: bobbing beside a shimmering line. */
function Working({ slow }: { slow: boolean }) {
  return <p role="status" className={cn(styles.shimmer, "py-0.5 text-[13.5px] font-medium")}>{slow ? "Still working on it…" : "Thinking…"}</p>
}

/** Buddy thinking before its row has arrived (the person just spoke). */
export function BuddyThinking() {
  return (
    <li className={cn(styles.buddyIn, "flex items-start gap-2.5")}>
      <BuddyMascot size={26} thinking className="mt-0.5" />
      <Working slow={false} />
    </li>
  )
}

/** A button the person pressed, shown as their side of the chat. */
export function PressedChip({ label }: { label: string }) {
  return (
    <li className={cn(styles.sent, "flex justify-end")}>
      <span dir="auto" className="inline-flex max-w-[88%] items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[12.5px] font-medium text-slate-600">
        <Check aria-hidden className="h-3 w-3 shrink-0 text-brand" strokeWidth={3} />
        <span className="truncate">{label}</span>
      </span>
    </li>
  )
}

/** The first welcome's small card: who is who, in one line each. */
export function MeetTheTeam() {
  return (
    <div className="mt-3 rounded-[16px] border border-slate-200/80 bg-white px-3.5 py-3">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">Your design team</p>
      <ul className="mt-2 space-y-2.5">
        <TeamLine who="buddy" name="Design Buddy" line="Gets your Design kit ready with you." />
        <TeamLine who="creative_director" name="Creative director and team" line="Shape the idea and the story." waiting />
        <TeamLine who="art_director" name="Art director and team" line="Shape the look and the layout." waiting />
      </ul>
    </div>
  )
}

function TeamLine({ who, name, line, waiting = false }: { who: "buddy" | "creative_director" | "art_director"; name: string; line: string; waiting?: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      <BuddyMascot who={who} size={24} dim={waiting} />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[13px] font-semibold leading-tight", waiting ? "text-slate-500" : "text-slate-900")}>{name}</span>
        <span className="block text-[12px] leading-snug text-slate-500">{line}{waiting && " Joins once your kit is ready."}</span>
      </span>
    </li>
  )
}

/** The brief draft or the answer a Yes would save, shown as it will be saved. */
function DraftCard({ text, kind }: { text: string; kind: "brief" | "answer" }) {
  return (
    <figure className="mt-2.5 rounded-[14px] border border-slate-200 bg-white px-3.5 py-2.5">
      <figcaption className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">{kind === "brief" ? "Your brief, as I understood it" : "Your answer"}</figcaption>
      <p dir="auto" className="mt-1 max-h-[220px] overflow-y-auto whitespace-pre-wrap text-[13px] leading-[1.55] text-slate-700 [overflow-wrap:anywhere]">{text}</p>
    </figure>
  )
}

function MainButton({ children, busy, disabled, onClick }: { children: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-busy={busy}
      className={cn(styles.press, "inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold tracking-[-0.004em] text-white shadow-sm",
        "hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 disabled:opacity-60")}>
      {busy ? <span className={styles.sending}>One moment…</span> : children}
    </button>
  )
}

function QuietButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={cn(styles.press, "inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50")}>
      {children}
    </button>
  )
}

/**
 * The words so far, typed in at a steady pace that catches up when it falls behind.
 * Shown whole at once when `animate` is off (an old message) or motion is reduced.
 */
function useTypedText(text: string, animate: boolean): string {
  const [count, setCount] = useState(0)
  const shown = useRef(0)
  const calm = useReducedMotion()
  const typing = animate && !calm
  useEffect(() => {
    if (!typing) return
    let frame = 0
    let last = performance.now()
    const step = (now: number) => {
      const behind = text.length - shown.current
      if (behind <= 0) return
      const perSecond = Math.max(LETTERS_PER_SECOND, behind * 2.5)
      const more = Math.max(1, Math.floor(((now - last) / 1000) * perSecond))
      last = now
      shown.current = Math.min(text.length, shown.current + more)
      setCount(shown.current)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [text, typing])
  return typing ? text.slice(0, count) : text
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(query.matches)
    const timer = window.setTimeout(update, 0)
    query.addEventListener("change", update)
    return () => {
      window.clearTimeout(timer)
      query.removeEventListener("change", update)
    }
  }, [])
  return reduced
}
