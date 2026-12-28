"use client"

/**
 * The chat with the design team (creative director + art director), on the
 * left of the Custom Design screen.
 *
 * Three things work now: answering the brand guideline's questions, choosing the
 * fonts (TalkFonts.tsx), and the saved chat (hooks/useDesignChat.ts). While a
 * question is open, its text docks above the box and Send saves the answer
 * (TalkReply.tsx); otherwise Send saves a message, and the whole chat comes back
 * on the next visit. Nothing replies yet: when the design team is built, its
 * replies are saved the same way (plan design/saved-chat.md).
 *
 * Solid, not translucent: it holds reading and typing, and the pages must
 * never show through it. It slides out to the left and comes back the same
 * way (preview.module.css `.panelLeft`); while hidden it is inert, so Tab never
 * lands in it.
 *
 * Plans: Centriton/.claude/plans/custom-design-entry-basic-ui.md, design/answer-in-chat.md and design/saved-chat.md
 */

import {
  ArrowUp, CornerUpLeft, FileText, ImageIcon, Palette, PanelLeftClose, Sparkles, Type, WandSparkles,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"

import styles from "@/components/report/create-design/preview.module.css"
import { chatDraftKey, useDesignChat } from "@/hooks/useDesignChat"
import { useLiveText, type DesignTalk } from "@/hooks/useDesignTalk"
import { readLocal, useKitMaterials, writeLocal, type KitFiles } from "@/hooks/useKitMaterials"
import type { BrandColour } from "@/lib/api/customDesign"
import { MAX_MESSAGE_CHARS } from "@/lib/designChat"
import { coloursAskedAbout, isFontQuestion, MAX_ANSWER_CHARS, unanswered } from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import kitStyles from "./custom-design.module.css"
import { FontPair, TalkFonts } from "./TalkFonts"
import { TalkChoose, TalkMessages, TalkQuote, type ColourChoice } from "./TalkReply"
import { askedColours, letterMeanings, TalkStage, usePagesReady, useSeenColours } from "./TalkStage"

/** The tallest the message box grows before it scrolls: about six lines. */
const MAX_BOX_HEIGHT = 140

/** Ideas shown before anything is typed. Picking one only fills the box. */
const SUGGESTIONS: { icon: LucideIcon; text: string }[] = [
  { icon: FileText, text: "Here is our design brief" },
  { icon: Palette, text: "I'll upload our brand design guideline" },
  { icon: ImageIcon, text: "Use last year's report as a reference" },
  { icon: WandSparkles, text: "We want it to feel bold and modern" },
]

interface DesignChatPanelProps {
  cycleId: string
  talk: DesignTalk
  /** The kit's files, to add a missing font from here. */
  files: KitFiles
  /** Shows the open questions on the board, to pick one from. */
  onChooseQuestion: () => void
  /** Shown, or slid away to the left. */
  open: boolean
  onHide: () => void
}

/**
 * The chat sidebar of the Custom Design screen.
 *
 * @param props see DesignChatPanelProps
 */
export function DesignChatPanel({ cycleId, talk, files, onChooseQuestion, open, onHide }: DesignChatPanelProps) {
  const [message, setMessage] = useState("")
  const chat = useDesignChat(cycleId)
  const answer = useLiveText(talk.draft)
  const topic = talk.topic
  const text = topic ? answer : message
  const thread = useRef<HTMLDivElement | null>(null)
  const [picking, setPicking] = useState<BrandColour | null>(null)
  const fontTopic = topic && isFontQuestion(topic) ? topic : null
  const report = useKitMaterials(cycleId).data?.report
  const asked = topic && !fontTopic ? askedColours(talk.board, coloursAskedAbout(topic.item, talk.board?.content.colours)) : []
  const seen = useSeenColours(asked)
  usePagesReady(talk.board, unanswered(talk.questions))
  const colours: ColourChoice = {
    asked, seen, picking, onPick: setPicking,
  }
  const choosing = talk.choosing && !topic
  const openQuestions = unanswered(talk.questions)
  const answered = talk.questions.length - openQuestions.length
  const openFonts = unanswered(talk.fonts.questions)
  const messages = answered + talk.fonts.questions.length - openFonts.length + chat.messages.length
  const box = useRef<HTMLTextAreaElement | null>(null)
  const canSend = text.trim().length > 0

  // Grow the box with its text, up to MAX_BOX_HEIGHT, then let it scroll.
  // A layout effect so the new height is set before the browser paints.
  useLayoutEffect(() => {
    fitBoxToText(box.current)
  }, [text])

  // Answering starts with the cursor in the box, at the end of what's there.
  const pickUp = talk.pickedUp?.id
  useEffect(() => {
    if (!topic?.key) return
    const field = box.current
    field?.focus({ preventScroll: true })
    field?.setSelectionRange(field.value.length, field.value.length)
  }, [topic?.key, pickUp])

  // A new answer or message scrolls into view.
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight })
  }, [messages, talk.questions, talk.fonts.questions, topic])

  // Words typed but not sent on an earlier visit come back into the box. After
  // the first paint, so the server's page and the browser's first render agree.
  useEffect(() => {
    const left = readLocal(chatDraftKey(cycleId))
    if (!left) return
    const timer = window.setTimeout(() => setMessage((now) => now || left), 0)
    return () => window.clearTimeout(timer)
  }, [cycleId])

  const writeMessage = (words: string) => {
    setMessage(words)
    writeLocal(chatDraftKey(cycleId), words ? words : null)
  }

  const sendMessage = () => {
    if (!chat.send(message)) return
    writeMessage("")
  }

  const fillBoxWithSuggestion = (text: string) => {
    writeMessage(text)
    box.current?.focus()
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    send()
  }

  const send = () => {
    if (topic) talk.send(answer, "text", letterMeanings(asked, seen))
    else sendMessage()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends and Shift + Enter makes a new line, like every chat. Not
    // while an input method is still composing a word (Arabic, Japanese…).
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  // The way into the open questions: in the welcome, and under the answers once there are some.
  const askCard = openQuestions.length > 0 && (
    <button type="button" onClick={onChooseQuestion}
      className={cn(styles.press, styles.rise, kitStyles.asks, "flex w-full items-center gap-3 rounded-[18px] px-3.5 py-3 text-start text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2")}>
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-white/[0.15]"><CornerUpLeft className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold tracking-[-0.006em]">
          {openQuestions.length === 1 ? answered > 0 ? "1 question left" : "Your guideline left 1 question"
            : answered > 0 ? `${openQuestions.length} questions left` : `Your guideline left ${openQuestions.length} questions`}
        </span>
        <span dir="auto" className="block truncate text-[12px] text-white/70">{openQuestions[0].question}</span>
      </span>
    </button>
  )

  const fontCard = openFonts.length > 0 && (
    <button type="button" onClick={(event) => talk.answerFonts(event.currentTarget)}
      className={cn(styles.press, styles.rise, kitStyles.close, "flex w-full items-center gap-3 rounded-[18px] bg-white px-3.5 py-3 text-start focus-visible:outline-none")}>
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-brand/[0.09] text-brand"><Type className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold tracking-[-0.006em] text-slate-900">Choose your fonts</span>
        <span className="block truncate text-[12px] text-slate-500">
          {openFonts.length === 2 ? "One for headings, one for body text" : `Still open: ${openFonts[0].item.toLowerCase()}`}
        </span>
      </span>
    </button>
  )
  const cards = (askCard || fontCard) && <div className="space-y-2.5">{askCard}{fontCard}</div>

  return (
    <aside
      aria-label="Design team chat"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        styles.panel, styles.panelLeft, !open && styles.panelHidden, kitStyles.chat, (topic || choosing) && kitStyles.chatWide,
        "relative z-20 flex h-full shrink-0 flex-col border-e border-slate-200/80 bg-white",
      )}
    >
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-4">
        <span aria-hidden className={cn(styles.orb, "grid h-9 w-9 shrink-0 place-items-center rounded-full text-white")}>
          <Sparkles className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Your design team</h2>
          <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
            Creative director · Art director
          </p>
        </div>
        <button
          type="button"
          onClick={onHide}
          aria-label="Hide the chat"
          title="Hide the chat"
          className={cn(
            styles.press,
            "grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
        >
          <PanelLeftClose className="h-[18px] w-[18px]" />
        </button>
      </header>
      <div aria-hidden className="h-px shrink-0 bg-slate-200/80" />

      {/* Answering: the page in question takes all the room there is. */}
      {fontTopic && (
        <div className={cn(kitStyles.stage, "min-h-0 flex-1 px-4 pt-4")}>
          <TalkFonts talk={talk} topic={fontTopic} report={report} files={files} />
        </div>
      )}
      {topic && !fontTopic && talk.board && (
        <div className={cn(kitStyles.stage, "min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-4")}>
          <TalkStage key={topic.key} board={talk.board} topic={topic} asked={asked} seen={seen} onPick={setPicking} />
        </div>
      )}

      {choosing && (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6"><TalkChoose talk={talk} /></div>
      )}

      <div ref={thread} hidden={topic !== null || choosing} className="min-h-0 flex-1 overflow-y-auto px-5">
        {chat.loadFailed && (
          <p role="status" className={cn(kitStyles.sending, "pt-4 text-center text-[12px] text-slate-500")}>
            Couldn&apos;t load your earlier messages. Trying again…
          </p>
        )}
        {messages > 0 ? <div className="flex min-h-full flex-col justify-end"><TalkMessages talk={talk} chat={chat} /><FontPair talk={talk} report={report} />{cards && <div className="pb-4">{cards}</div>}</div> : chat.loading ? null : (
        <div className="flex min-h-full flex-col justify-center py-8">
          <span aria-hidden className={cn(styles.orb, styles.rise, "mb-5 grid h-12 w-12 place-items-center rounded-2xl text-white")}>
            <Sparkles className="h-6 w-6" />
          </span>
          <h3 className={cn(styles.rise, "text-[19px] font-semibold leading-[1.2] tracking-[-0.018em] text-slate-900")}>
            Let&apos;s design your report
          </h3>
          <p className={cn(styles.rise, "mt-1.5 text-[13.5px] leading-[1.5] text-slate-500")}>
            Tell us about the report you want. We&apos;ll ask for your brief, your brand design guideline,
            your fonts and any references, then draft a design concept for you.
          </p>

          {cards && <div className="mt-6">{cards}</div>}

          <ul className={cn(cards ? "mt-3" : "mt-6", "space-y-2")} aria-label="Suggestions">
            {SUGGESTIONS.map((suggestion, index) => {
              const Icon = suggestion.icon
              return (
                <li key={suggestion.text} className={styles.rise} style={{ ["--i" as string]: index + 1 }}>
                  <button
                    type="button"
                    onClick={() => fillBoxWithSuggestion(suggestion.text)}
                    className={cn(
                      styles.press,
                      "group flex w-full items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 text-start",
                      "hover:border-slate-300 hover:bg-slate-50 hover:shadow-[0_6px_18px_-12px_rgb(15_23_42/0.4)]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                    )}
                  >
                    <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand/[0.08] text-brand">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700 group-hover:text-slate-900">
                      {suggestion.text}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        )}
      </div>

      <footer hidden={choosing} className="shrink-0 px-4 pb-4 pt-2">
        {topic && <TalkQuote key={topic.key} cycleId={cycleId} talk={talk} topic={topic} colours={colours} />}
        <form
          onSubmit={handleSubmit}
          className={cn(
            "flex items-end gap-2 rounded-[20px] border border-slate-200 bg-white py-1.5 pe-1.5 ps-3.5 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-colors",
            "focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10",
          )}
        >
          <label htmlFor="design-team-message" className="sr-only">{topic ? `Your answer: ${topic.question}` : "A message for your design team"}</label>
          <textarea
            id="design-team-message"
            ref={box}
            rows={1}
            value={text}
            maxLength={topic ? MAX_ANSWER_CHARS : MAX_MESSAGE_CHARS}
            onChange={(event) => (topic ? talk.write(event.target.value) : writeMessage(event.target.value))}
            onKeyDown={handleKeyDown}
            placeholder={topic ? "Your answer…" : "Describe the report you want…"}
            dir="auto"
            aria-describedby="design-team-help"
            className="min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-[1.45] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            style={{ maxHeight: MAX_BOX_HEIGHT }}
          />
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send"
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
        <p id="design-team-help" className="mt-1.5 px-1 text-[11.5px] text-slate-400">
          {topic ? "Enter to answer · Esc to stop" : "Enter to send · Shift + Enter for a new line"}
        </p>
      </footer>
    </aside>
  )
}

/**
 * Make the message box exactly as tall as its text, up to MAX_BOX_HEIGHT
 * (its max-height style), after which it scrolls.
 *
 * @param box the textarea, or null before it mounts
 */
function fitBoxToText(box: HTMLTextAreaElement | null): void {
  if (!box) return
  box.style.height = "auto"
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`
}
