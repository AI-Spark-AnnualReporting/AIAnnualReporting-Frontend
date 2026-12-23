"use client"

/**
 * The pieces of answering in the chat: the quoted question docked above the text
 * box (it flies in from where it was picked up), its quick answers, and the sent
 * answers as messages.
 *
 * Plan: Centriton/.claude/plans/design/answer-in-chat.md
 */

import { Check, CornerUpLeft, Pipette, RotateCcw, Sparkles, X } from "lucide-react"
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"

import type { DesignTalk, PickedUp } from "@/hooks/useDesignTalk"
import { useBrandActions } from "@/hooks/useDesignKit"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import type { BrandColour } from "@/lib/api/customDesign"
import { shownColour } from "@/lib/colour"
import { answeredInOrder, coloursAskedAbout, quickOptions, unanswered, YOU_DECIDE, type OpenQuestion } from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import { colourPages, SheetViewer } from "./BrandBoard"
import { ColourPicker } from "./ColourPicker"
import styles from "./custom-design.module.css"

const FLIGHT_MS = 360

/** The picked-up card itself flies along a small arc and shrinks into the quote. */
function fly(from: HTMLElement, to: HTMLElement, panel: HTMLElement | null): void {
  const start = from.getBoundingClientRect()
  const end = to.getBoundingClientRect()
  // A chat that is still sliding in: aim at where the quote will be, not where it is.
  const slidingBy = panel ? panel.getBoundingClientRect().left : 0
  if (start.width === 0 || start.bottom < 0 || start.top > window.innerHeight) return
  const ghost = from.cloneNode(true) as HTMLElement
  ghost.setAttribute("aria-hidden", "true")
  ghost.inert = true
  Object.assign(ghost.style, {
    position: "fixed", left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px`, height: `${start.height}px`,
    margin: "0", zIndex: "60", pointerEvents: "none", transformOrigin: "0 0", overflow: "hidden", willChange: "transform, opacity",
  })
  document.body.appendChild(ghost)
  const x = end.left - slidingBy - start.left
  const y = end.top - start.top
  const scale = Math.min(1, end.width / start.width)
  const flight = ghost.animate([
    { transform: "none", opacity: 1, boxShadow: "0 1px 2px rgb(15 23 42 / 0.06)" },
    { transform: `translate(${x * 0.55}px, ${y * 0.55 - 28}px) scale(${(1 + scale) / 2})`, opacity: 1, offset: 0.5, boxShadow: "0 30px 60px -20px rgb(28 24 86 / 0.55)" },
    { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0, boxShadow: "0 8px 20px -10px rgb(28 24 86 / 0.3)" },
  ], { duration: FLIGHT_MS, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" })
  flight.onfinish = () => ghost.remove()
  flight.oncancel = () => ghost.remove()
}

/** Where a question came from: its page in the book, as a small picture that opens. */
function PagePeek({ talk, question }: { talk: DesignTalk; question: OpenQuestion }) {
  const [open, setOpen] = useState(false)
  const sheet = question.sheets?.[0]
  const info = sheet === undefined ? undefined : talk.board?.content.sheets?.[String(sheet)]
  const picture = info?.image ? talk.board?.urls[info.image] : undefined
  if (!talk.board || sheet === undefined || !picture) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Open ${info?.label ?? "the page"}`} title={info?.label}
        className={cn(styles.press, "h-[52px] w-[76px] shrink-0 overflow-hidden rounded-[9px] bg-slate-100 shadow-[0_0_0_1px_rgb(15_23_42/0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
        <img src={picture} alt="" className="h-full w-full object-cover" />
      </button>
      {open && <SheetViewer board={talk.board} sheet={sheet} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The question being answered, docked above the text box, with its quick answers. */
export function TalkQuote({ cycleId, talk, topic }: { cycleId: string; talk: DesignTalk; topic: OpenQuestion }) {
  const quote = useRef<HTMLDivElement | null>(null)
  const flown = useRef<PickedUp | null>(null)
  const { pickedUp } = talk

  // Before the first paint of the quote, so the card seems to be the very same thing.
  useLayoutEffect(() => {
    const target = quote.current
    if (!target || !pickedUp || flown.current === pickedUp) return
    flown.current = pickedUp
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    fly(pickedUp.element, target, target.closest("aside"))
    target.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: FLIGHT_MS })
  }, [pickedUp])

  return (
    <div data-talk className="space-y-2 pb-2">
      <div ref={quote} className={cn(styles.quote, "flex items-start gap-2.5 rounded-[16px] p-2.5")}>
        <div className="min-w-0 flex-1 ps-1">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-brand">
            <CornerUpLeft aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span dir="auto" className="truncate">{topic.item || "Your guideline asks"}</span>
            {talk.place && <span className="shrink-0 font-medium tabular-nums text-slate-400">{talk.place.at} of {talk.place.of}</span>}
          </p>
          <p dir="auto" title={topic.question} className="mt-0.5 line-clamp-3 text-[12.5px] leading-[1.45] text-slate-700">{topic.question}</p>
        </div>
        <PagePeek talk={talk} question={topic} />
        <button type="button" onClick={talk.cancel} aria-label="Stop answering this" title="Stop answering (Esc)"
          className={cn(styles.press, "-me-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <QuickAnswers cycleId={cycleId} talk={talk} topic={topic} />
    </div>
  )
}

/** One-tap answers: the book's own values, setting the colour, or leaving it to the directors. */
function QuickAnswers({ cycleId, talk, topic }: { cycleId: string; talk: DesignTalk; topic: OpenQuestion }) {
  const { setColour } = useBrandActions(cycleId)
  const [picking, setPicking] = useState<BrandColour | null>(null)
  const colours = coloursAskedAbout(topic.item, talk.board?.content.colours)
  return (
    <div className="flex flex-wrap gap-1.5">
      {quickOptions(topic.options).map((option) => <Quick key={option} onClick={() => talk.send(option, "option")}>{option}</Quick>)}
      {colours.map((colour) => (
        <Quick key={colour.key} onClick={() => { setColour.reset(); setPicking(colour) }}>
          <span aria-hidden className="h-3.5 w-3.5 rounded-full shadow-[inset_0_0_0_1px_rgb(15_23_42/0.15)]" style={{ background: shownColour(colour)?.hex ?? "#fff" }} />
          {colours.length > 1 ? `Set ${colour.name}` : "Set the colour"}
          <Pipette aria-hidden className="h-3 w-3 text-slate-400" />
        </Quick>
      ))}
      <Quick onClick={() => talk.send(YOU_DECIDE, "decide")}><Sparkles aria-hidden className="h-3.5 w-3.5 text-brand" />{YOU_DECIDE}</Quick>
      {talk.place && talk.place.at < talk.place.of && <Quick quiet onClick={talk.skip}>Skip</Quick>}
      {picking && talk.board && (
        <ColourPicker
          name={picking.name}
          startHex={shownColour(picking)?.hex ?? null}
          pages={colourPages(talk.board, picking)}
          saving={setColour.isPending}
          error={setColour.isError ? readError(setColour.error as MutationError, "Couldn't save the colour. Try again.") : null}
          onSave={(hex) => setColour.mutate({ key: picking.key, hex }, { onSuccess: () => { setPicking(null); talk.send(`${picking.name || "The colour"} is ${hex}`, "colour") } })}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}

function Quick({ children, onClick, quiet }: { children: ReactNode; onClick: () => void; quiet?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cn(styles.press, styles.quick, "inline-flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        quiet ? "text-slate-500 hover:bg-slate-900/[0.05]" : "bg-white text-slate-800 shadow-[0_0_0_1px_rgb(15_23_42/0.12),0_1px_2px_rgb(15_23_42/0.05)] hover:shadow-[0_0_0_1.5px_var(--color-brand)]")}>
      {children}
    </button>
  )
}

/** The sent answers, oldest first, each with the question it answers. */
export function TalkMessages({ talk }: { talk: DesignTalk }) {
  const messages = answeredInOrder(talk.questions)
  const allDone = messages.length > 0 && unanswered(talk.questions).length === 0 && Object.keys(talk.problems).length === 0
  return (
    <ol className="space-y-5 py-5" aria-label="Your answers" aria-live="polite">
      {messages.map((question) => {
        const problem = talk.problems[question.key]
        const hex = question.answer.kind === "colour" ? /#[0-9A-Fa-f]{6}/.exec(question.answer.text)?.[0] : undefined
        return (
          // Keyed by the words too, so a changed answer arrives like a new message.
          <li key={question.key + question.answer.text} className={cn(styles.sent, "group flex flex-col items-end")}>
            <div className={cn(styles.bubble, "max-w-[88%] rounded-[20px] rounded-ee-[7px] p-1.5 text-white", problem && "opacity-80")}>
              <p dir="auto" title={question.question} className="line-clamp-2 rounded-[14px] bg-white/[0.13] px-3 py-1.5 text-[11.5px] leading-[1.45] text-white/80">
                <span className="font-semibold text-white">{question.item}</span> {question.question}
              </p>
              <p dir="auto" className="flex items-center gap-2 whitespace-pre-wrap px-3 pb-1.5 pt-2 text-[14px] leading-[1.45] [overflow-wrap:anywhere]">
                {hex && <span aria-hidden className="h-4 w-4 shrink-0 rounded-full shadow-[0_0_0_2px_rgb(255_255_255/0.85)]" style={{ background: hex }} />}
                {question.answer.text}
              </p>
            </div>
            <div className="mt-1 flex min-h-[22px] items-center gap-2 px-1 text-[11.5px]">
              {problem ? (
                <>
                  <span role="alert" className="text-red-600">Not saved. {problem}</span>
                  <TextButton onClick={() => talk.resend(question)}><RotateCcw aria-hidden className="h-3 w-3" />Try again</TextButton>
                </>
              ) : (
                <>
                  <TextButton onClick={() => talk.answer(question)}>Change</TextButton>
                  <span className="inline-flex items-center gap-1 text-slate-400"><Check aria-hidden className="h-3 w-3 text-emerald-600" strokeWidth={3} />Saved for your design team</span>
                </>
              )}
            </div>
          </li>
        )
      })}
      {allDone && (
        <li className={cn(styles.sent, "flex items-center gap-3 rounded-[18px] bg-emerald-50 px-3.5 py-3")}>
          <span aria-hidden className={cn(styles.cheer, "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-500 text-white")}><Check className="h-4 w-4" strokeWidth={3} /></span>
          <p className="text-[13px] leading-snug text-emerald-900"><span className="font-semibold">That&apos;s everything.</span> Your guideline has no open questions left.</p>
        </li>
      )}
    </ol>
  )
}

function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cn(styles.press, "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold text-brand hover:bg-brand/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
      {children}
    </button>
  )
}
