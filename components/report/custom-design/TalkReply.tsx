"use client"

/**
 * The pieces of answering in the chat: the quoted question docked above the text
 * box (it flies in from where it was picked up), its quick answers, and the sent
 * answers as messages.
 *
 * Plans: Centriton/.claude/plans/design/answer-in-chat.md and fonts-in-chat.md
 */

import { ArrowRight, Check, ChevronLeft, CornerUpLeft, Pipette, RotateCcw, Sparkles, X } from "lucide-react"
import { useLayoutEffect, useRef, type ReactNode } from "react"

import type { DesignChat } from "@/hooks/useDesignChat"
import type { DesignTalk, PickedUp } from "@/hooks/useDesignTalk"
import { useBrandActions } from "@/hooks/useDesignKit"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import type { BrandColour, BuddyButton } from "@/lib/api/customDesign"
import { shownColour } from "@/lib/colour"
import { mergeByTime, type ChatMessage } from "@/lib/designChat"
import {
  answeredInOrder, lettersMentioned, meaningWords, quickOptions, unanswered, YOU_DECIDE, type OpenQuestion, type QuestionAnswer,
} from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import { useLiveFont } from "@/hooks/useKitMaterials"
import { bestSample, type FontFamily } from "@/lib/kitMaterials"

import { colourPages } from "./BrandBoard"
import { BuddyMessage, BuddyThinking, PressedChip } from "./BuddyMessage"
import { ColourPicker } from "./ColourPicker"
import styles from "./custom-design.module.css"
import type { AskedColour } from "./TalkStage"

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

/** Setting a colour as the answer: which colours, how they look on the page, and which is open in the picker. */
export interface ColourChoice {
  asked: AskedColour[]
  seen: Record<string, string>
  picking: BrandColour | null
  onPick: (colour: BrandColour | null) => void
}

/** The question being answered, docked above the text box, with its quick answers. */
export function TalkQuote({ cycleId, talk, topic, colours }: { cycleId: string; talk: DesignTalk; topic: OpenQuestion; colours: ColourChoice }) {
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
        <button type="button" onClick={talk.cancel} aria-label="Stop answering this" title="Stop answering (Esc)"
          className={cn(styles.press, "-me-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <QuickAnswers cycleId={cycleId} talk={talk} topic={topic} colours={colours} />
    </div>
  )
}

/** One-tap answers: the book's own values, setting the colour, or leaving it to the directors. */
function QuickAnswers({ cycleId, talk, topic, colours }: { cycleId: string; talk: DesignTalk; topic: OpenQuestion; colours: ColourChoice }) {
  const { setColour } = useBrandActions(cycleId)
  const { asked, seen, picking, onPick } = colours
  // The ones with a close-up above are set by clicking it.
  const withoutCard = asked.filter((item) => !item.spot || !topic.sheets?.includes(item.spot.sheet))
  return (
    <div className="flex flex-wrap gap-1.5">
      {quickOptions(topic.options).map((option) => <Quick key={option} onClick={() => talk.send(option, "option")}>{option}</Quick>)}
      {withoutCard.map(({ colour }) => (
        <Quick key={colour.key} onClick={() => onPick(colour)}>
          <span aria-hidden className="h-4 w-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(15_23_42/0.15)]" style={{ background: shownColour(colour)?.hex ?? "#fff" }} />
          <span className="truncate">{withoutCard.length > 1 ? `Set ${colour.name}` : "Set the colour"}</span>
          <Pipette aria-hidden className="h-3 w-3 shrink-0 text-slate-400" />
        </Quick>
      ))}
      <Quick onClick={() => talk.send(YOU_DECIDE, "decide")}><Sparkles aria-hidden className="h-3.5 w-3.5 text-brand" />{YOU_DECIDE}</Quick>
      {talk.place && talk.place.at < talk.place.of && <Quick quiet onClick={talk.skip}>Skip</Quick>}
      {picking && talk.board && (
        <ColourPicker
          name={picking.name}
          startHex={shownColour(picking)?.hex ?? null}
          suggestedHex={seen[picking.key] || undefined}
          pages={colourPages(talk.board, picking)}
          saving={setColour.isPending}
          error={setColour.isError ? readError(setColour.error as MutationError, "Couldn't save the colour. Try again.") : null}
          onSave={(hex) => setColour.mutate({ key: picking.key, hex }, { onSuccess: () => { onPick(null); talk.send(answerFor(asked, picking, hex), "colour") } })}
          onClose={() => { setColour.reset(); onPick(null) }}
        />
      )}
    </div>
  )
}

/** "20% Black (Darker of the two swatches…) is #CCCCCC": which one is only said when two share a name. */
function answerFor(asked: AskedColour[], picked: BrandColour, hex: string): string {
  const twins = asked.filter((item) => item.colour.name === picked.name)
  // Its role, not its letter: the letters are gone once the question is answered.
  const which = twins.length > 1 && picked.role ? ` (${picked.role.split(/[;.]/)[0].trim()})` : ""
  return `${picked.name || "The colour"}${which} is ${hex}`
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

/** While a question is being picked on the board: what to do, and the shape of what will appear. */
export function TalkChoose({ talk }: { talk: DesignTalk }) {
  const total = talk.questions.length
  const done = total - unanswered(talk.questions).length
  return (
    <div data-talk className="flex min-h-full flex-col">
      <button type="button" onClick={talk.stopChoosing} title="Back to chat (Esc)"
        className={cn(styles.press, "-ms-2 mb-4 inline-flex h-9 items-center gap-1 self-start rounded-full bg-slate-900/[0.05] pe-3.5 ps-2 text-[13px] font-semibold text-slate-800 hover:bg-slate-900/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50")}>
        <ChevronLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" /> Back to chat
      </button>
      <div aria-hidden className={cn(styles.stagePart, styles.waiting)}>
        <div className={cn(styles.waitingShape, "aspect-video rounded-[14px]")} />
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className={cn(styles.waitingShape, "h-16 rounded-[14px]")} />
          <div className={cn(styles.waitingShape, "h-16 rounded-[14px]")} />
        </div>
      </div>
      <div className={cn(styles.stagePart, "my-auto py-5")} role="status">
        <h3 className="flex items-center gap-2.5 text-[22px] font-semibold leading-[1.2] tracking-[-0.022em] text-slate-900">
          Select a question
          <ArrowRight aria-hidden className={cn(styles.nudge, "h-5 w-5 text-brand rtl:-scale-x-100")} strokeWidth={2.4} />
        </h3>
        <p className="mt-1.5 max-w-[34ch] text-[14px] leading-[1.5] text-slate-500">Its details will appear here, and you can answer it right away.</p>
      </div>
      <div className={cn(styles.stagePart, "flex items-center gap-3")}>
        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-900/[0.07]">
          <div className={cn(styles.answeredBar, "h-full rounded-full bg-emerald-500")} style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
        </div>
        <span className="shrink-0 text-[12px] tabular-nums text-slate-500">{done} of {total} answered</span>
      </div>
    </div>
  )
}

/** What the letters in an answer meant: "B: Darker of the two swatches". Nothing when it mentions none. */
export function LetterNotes({ answer, className }: { answer: QuestionAnswer; className?: string }) {
  const mentioned = lettersMentioned(answer)
  if (mentioned.length === 0) return null
  return (
    <ul className={cn("space-y-0.5 text-[12px] leading-[1.45]", className)}>
      {mentioned.map((meaning) => (
        <li key={meaning.letter} className="flex items-start gap-1.5">
          <span aria-hidden className="mt-[3px] h-3 w-3 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(15_23_42/0.2)]" style={{ background: meaning.looks_like || "transparent" }} />
          <span dir="auto" className="min-w-0"><span className="font-semibold">{meaning.letter}:</span> {meaningWords(meaning)}</span>
        </li>
      ))}
    </ul>
  )
}

/** The sent answers, oldest first, each with the question it answers. */
export function TalkMessages({ talk, chat, onAction }: {
  talk: DesignTalk
  chat: DesignChat
  /** A button under one of Buddy's messages was pressed. */
  onAction: (messageId: number, button: BuddyButton & { text?: string }) => void
}) {
  const answers = answeredInOrder<OpenQuestion>([...talk.questions, ...talk.fonts.questions])
    .map((question) => ({ at: question.answer.answered_at, question }))
  const thread = mergeByTime<{ at: string; question: AnsweredQuestion }, ChatMessage>(answers, chat.messages)
  const allDone = talk.questions.length > 0 && unanswered(talk.questions).length === 0 && Object.keys(talk.problems).length === 0
  return (
    <ol className="space-y-5 py-5" aria-label="Your messages" aria-live="polite">
      {thread.map((item) => ("question" in item
        ? <AnswerItem key={item.question.key + item.question.answer.text} talk={talk} question={item.question} />
        : <ChatItem key={item.client_id ?? `saved-${item.id}`} chat={chat} message={item} onAction={onAction}
          about={item.about ? questionName(talk, item.about.question_key) : undefined} />))}
      {chat.thinking && <BuddyThinking />}
      {allDone && (
        <li className={cn(styles.sent, "flex items-center gap-3 rounded-[18px] bg-emerald-50 px-3.5 py-3")}>
          <span aria-hidden className={cn(styles.cheer, "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-500 text-white")}><Check className="h-4 w-4" strokeWidth={3} /></span>
          <p className="text-[13px] leading-snug text-emerald-900"><span className="font-semibold">That&apos;s everything.</span> Your guideline has no open questions left.</p>
        </li>
      )}
    </ol>
  )
}

type AnsweredQuestion = OpenQuestion & { answer: QuestionAnswer }

/** One answer to a guideline question (or a font choice), with Change, or Try again when it didn't save. */
function AnswerItem({ talk, question }: { talk: DesignTalk; question: AnsweredQuestion }) {
  const problem = talk.problems[question.key]
  const hex = question.answer.kind === "colour" ? /#[0-9A-Fa-f]{6}/.exec(question.answer.text)?.[0] : undefined
  return (
    // Keyed by the words too (by the caller), so a changed answer arrives like a new message.
    <li className={cn(styles.sent, "group flex flex-col items-end")}>
      <div className={cn(styles.bubble, "max-w-[88%] rounded-[20px] rounded-ee-[7px] p-1.5 text-white", problem && "opacity-80")}>
        <p dir="auto" title={question.question} className="line-clamp-2 rounded-[14px] bg-white/[0.13] px-3 py-1.5 text-[11.5px] leading-[1.45] text-white/80">
          <span className="font-semibold text-white">{question.item}</span> {question.question}
        </p>
        <p dir="auto" className="flex items-center gap-2 whitespace-pre-wrap px-3 pb-1.5 pt-2 text-[14px] leading-[1.45] [overflow-wrap:anywhere]">
          {hex && <span aria-hidden className="h-4 w-4 shrink-0 rounded-full shadow-[0_0_0_2px_rgb(255_255_255/0.85)]" style={{ background: hex }} />}
          {question.answer.kind === "font"
            ? <FontWords name={question.answer.text} family={talk.fonts.families.find((family) => family.name === question.answer.family)} />
            : question.answer.text}
        </p>
        <LetterNotes answer={question.answer} className="px-3 pb-2 text-white/75" />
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
}

/** A message of the chat: Buddy's, a pressed button, or one the user wrote. */
function ChatItem({ chat, message, onAction, about }: {
  chat: DesignChat
  message: ChatMessage
  onAction: (messageId: number, button: BuddyButton & { text?: string }) => void
  /** The question this message replies to, by name. */
  about?: string
}) {
  if (message.actor === "buddy" && message.id !== null) {
    const id = message.id
    return (
      <BuddyMessage message={message} live={chat.liveId === id} animate={chat.isFresh(id)}
        pressing={chat.pressing?.messageId === id ? chat.pressing.action : null}
        problem={chat.pressProblem?.messageId === id ? chat.pressProblem.text : null}
        onAction={(button) => onAction(id, button)} onRetry={() => chat.retryReply(id)} />
    )
  }
  if (message.choice) return <PressedChip label={message.choice.label} />
  return <MessageItem chat={chat} message={message} about={about} />
}

/** "Re: Logo colours": the open question a typed reply was about, by its name. */
function questionName(talk: DesignTalk, key: string): string | undefined {
  const question = [...talk.questions, ...talk.fonts.questions].find((item) => item.key === key)
  return question ? `Re: ${question.item}` : undefined
}

/** One message the user wrote: saved, on its way, or not sent (with Try again and Remove). */
function MessageItem({ chat, message, about }: { chat: DesignChat; message: ChatMessage; about?: string }) {
  const failed = message.state === "failed"
  const clientId = message.client_id
  return (
    <li className={cn(styles.sent, "flex flex-col items-end")}>
      <div className={cn(styles.bubble, "max-w-[88%] rounded-[20px] rounded-ee-[7px] px-3.5 py-2 text-white", failed && "opacity-80")}>
        {about && <p dir="auto" className="mb-1 truncate text-[11.5px] font-semibold text-white/75">{about}</p>}
        <p dir="auto" className="whitespace-pre-wrap text-[14px] leading-[1.45] [overflow-wrap:anywhere]">{message.text}</p>
      </div>
      <div className="mt-1 flex min-h-[8px] items-center gap-2 px-1 text-[11.5px]">
        {failed && clientId ? (
          <>
            <span role="alert" className="text-red-600">Not sent. {message.problem}</span>
            <TextButton onClick={() => chat.retry(clientId)}><RotateCcw aria-hidden className="h-3 w-3" />Try again</TextButton>
            <TextButton onClick={() => chat.discard(clientId)}>Remove</TextButton>
          </>
        ) : message.state === "sending" ? (
          <span className={cn(styles.sending, "text-slate-400")}>Sending…</span>
        ) : null}
      </div>
    </li>
  )
}

/** A chosen font's name, in its own letters when we have its file. */
function FontWords({ name, family }: { name: string; family: FontFamily | undefined }) {
  const live = useLiveFont(family && bestSample(family.files))
  return <span className={live ? "text-[19px] leading-tight" : undefined} style={live ? { fontFamily: `"${live}", inherit`, fontWeight: "normal" } : undefined}>{name}</span>
}

function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cn(styles.press, "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold text-brand hover:bg-brand/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
      {children}
    </button>
  )
}
