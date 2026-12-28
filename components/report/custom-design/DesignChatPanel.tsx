"use client"

/**
 * The chat on the left of the Custom Design screen: Design Buddy, the neutral
 * guide that gets the Design kit ready with the person (the creative and art
 * directors join later).
 *
 * Buddy writes the welcome itself, suggests one next step at a time as a button,
 * lights up what it talks about, notices when the kit changes, and answers
 * whatever is typed. A typed reply to an open guideline question goes to Buddy
 * too: a clear answer is saved, a question back gets a real reply. Taps on the
 * book's own options stay instant saves (TalkReply.tsx). Fonts are chosen in
 * TalkFonts.tsx. Everything is saved per report (hooks/useDesignChat.ts).
 *
 * Solid, not translucent: it holds reading and typing, and the pages must
 * never show through it. It slides out to the left and comes back the same
 * way (preview.module.css `.panelLeft`); while hidden it is inert, so Tab never
 * lands in it.
 *
 * Plans: Centriton/.claude/plans/design/answer-in-chat.md, saved-chat.md and design-buddy-welcome.md
 */

import { ArrowUp, MoreHorizontal, PanelLeftClose } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"

import styles from "@/components/report/create-design/preview.module.css"
import { chatDraftKey, useDesignChat, type DesignChat } from "@/hooks/useDesignChat"
import { brandRowOf, useDesignKit } from "@/hooks/useDesignKit"
import { useLiveText, type DesignTalk } from "@/hooks/useDesignTalk"
import { readLocal, useKitMaterials, writeLocal, type KitFiles } from "@/hooks/useKitMaterials"
import type { BrandColour, BuddyButton, KitRowKey } from "@/lib/api/customDesign"
import { kitFingerprint, kitProgress, MAX_MESSAGE_CHARS } from "@/lib/designChat"
import { coloursAskedAbout, isFontQuestion, MAX_ANSWER_CHARS, unanswered } from "@/lib/designTalk"
import { openRowPicker, pointAt } from "@/lib/kitHighlight"
import { cn } from "@/lib/utils"

import { BuddyMascot } from "./BuddyMascot"
import { BuddyMessage, BuddyThinking } from "./BuddyMessage"
import kitStyles from "./custom-design.module.css"
import { rowTones } from "./DesignKitPanel"
import { KitStrip } from "./KitStrip"
import { StartOverSheet } from "./StartOverSheet"
import { FontPair, TalkFonts } from "./TalkFonts"
import { TalkChoose, TalkMessages, TalkQuote, type ColourChoice } from "./TalkReply"
import { askedColours, letterMeanings, TalkStage, usePagesReady, useSeenColours } from "./TalkStage"

/** The tallest the message box grows before it scrolls: about six lines. */
const MAX_BOX_HEIGHT = 140

/** The kit row an upload button opens (its own file picker and checks do the rest). */
const UPLOAD_ROWS: Partial<Record<BuddyButton["action"], KitRowKey>> = {
  upload_brand_guideline: "brand_guideline", upload_fonts: "fonts", upload_brief: "brief",
  upload_last_year_report: "last_year_report", add_references: "references",
}

interface DesignChatPanelProps {
  cycleId: string
  talk: DesignTalk
  /** The kit's files, to add a missing font from here. */
  files: KitFiles
  /** Shows the open questions on the board, to pick one from. */
  onChooseQuestion: () => void
  /** Opens the Brand board. */
  onOpenBoard: () => void
  /** Starts the quick look around the screen. */
  onShowAround: () => void
  /** Shown, or slid away to the left. */
  open: boolean
  onHide: () => void
}

/**
 * The chat sidebar of the Custom Design screen.
 *
 * @param props see DesignChatPanelProps
 */
export function DesignChatPanel({ cycleId, talk, files, onChooseQuestion, onOpenBoard, onShowAround, open, onHide }: DesignChatPanelProps) {
  const [message, setMessage] = useState("")
  const answer = useLiveText(talk.draft)
  const topic = talk.topic
  const text = topic ? answer : message
  const thread = useRef<HTMLDivElement | null>(null)
  const [picking, setPicking] = useState<BrandColour | null>(null)
  const [startingOver, setStartingOver] = useState(false)
  const fontTopic = topic && isFontQuestion(topic) ? topic : null
  const materials = useKitMaterials(cycleId).data
  const report = materials?.report
  const brand = brandRowOf(useDesignKit(cycleId).data)
  const chat = useDesignChat(cycleId, {
    onAnswerSaved: (questionKey, saved) => talk.took(questionKey, saved),
    onHighlight: (target) => pointAt(target),
  })
  const asked = topic && !fontTopic ? askedColours(talk.board, coloursAskedAbout(topic.item, talk.board?.content.colours)) : []
  const seen = useSeenColours(asked)
  usePagesReady(talk.board, unanswered(talk.questions))
  const colours: ColourChoice = {
    asked, seen, picking, onPick: setPicking,
  }
  const choosing = talk.choosing && !topic
  const answeredCount = talk.questions.length - unanswered(talk.questions).length + talk.fonts.questions.length - unanswered(talk.fonts.questions).length
  const lastText = chat.messages[chat.messages.length - 1]?.text.length ?? 0
  const box = useRef<HTMLTextAreaElement | null>(null)
  const canSend = text.trim().length > 0
  const progress = kitProgress(rowTones(brand, materials, talk.board !== undefined, talk.board?.content.typefaces.length ?? 0, files.uploads, false), materials?.skipped)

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

  // A new message, or more of Buddy's words, keeps the newest in view (unless the person scrolled up to read).
  const nearBottom = useRef(true)
  useEffect(() => {
    const element = thread.current
    if (element && nearBottom.current) element.scrollTo({ top: element.scrollHeight })
  }, [chat.messages.length, lastText, answeredCount, chat.thinking, topic])

  // Words typed but not sent on an earlier visit come back into the box. After
  // the first paint, so the server's page and the browser's first render agree.
  useEffect(() => {
    const left = readLocal(chatDraftKey(cycleId))
    if (!left) return
    const timer = window.setTimeout(() => setMessage((now) => now || left), 0)
    return () => window.clearTimeout(timer)
  }, [cycleId])

  useKitChanges(chat, [
    brand?.state, talk.board ? unanswered(talk.questions).length : null,
    ...(["font", "reference", "brief", "last_year_report"] as const).map((kind) => materials?.files.filter((file) => file.kind === kind).map((file) => file.id).join(",")),
    Boolean(materials?.brief.text.trim()), Boolean(materials?.font_choice?.headings && materials.font_choice.body),
    (materials?.skipped ?? []).join(","),
  ], text.trim().length > 0, materials !== undefined && brand !== undefined)

  const writeMessage = (words: string) => {
    setMessage(words)
    writeLocal(chatDraftKey(cycleId), words ? words : null)
  }

  const send = () => {
    if (topic) {
      // A typed reply to an open question goes to Buddy, who saves a clear answer or replies.
      if (chat.send(answer, { question_key: topic.key, ...(asked.length ? { letters: letterMeanings(asked, seen) } : {}) })) talk.write("")
      return
    }
    if (chat.send(message)) writeMessage("")
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    send()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends and Shift + Enter makes a new line, like every chat. Not
    // while an input method is still composing a word (Arabic, Japanese…).
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  /** A button under Buddy's message: its part on the screen happens now (inside the click, so a file picker may open), then it is saved. */
  const doAction = (messageId: number, button: BuddyButton & { text?: string }) => {
    const uploadRow = UPLOAD_ROWS[button.action]
    if (uploadRow) openRowPicker(uploadRow)
    else if (button.action === "answer_questions") onChooseQuestion()
    else if (button.action === "choose_fonts") talk.answerFonts()
    else if (button.action === "open_brand_board") onOpenBoard()
    else if (button.action === "open_kit") pointAt("kit")
    else if (button.action === "show_around") onShowAround()
    else if (button.action === "retry_brand_guideline") pointAt("brand_guideline", true)
    chat.press(messageId, button)
  }

  return (
    <aside
      aria-label="Chat with Design Buddy"
      aria-hidden={!open}
      inert={!open}
      data-highlight="chat"
      className={cn(
        styles.panel, styles.panelLeft, !open && styles.panelHidden, kitStyles.chat, (topic || choosing) && kitStyles.chatWide,
        "relative z-20 flex h-full shrink-0 flex-col border-e border-slate-200/80 bg-white",
      )}
    >
      <header className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-4">
        <BuddyMascot size={36} thinking={chat.thinking || chat.messages.some((item) => item.actor === "buddy" && item.status !== "done" && item.status !== "failed")} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Design Buddy</h2>
          <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
            {progress.done === progress.total ? "Your Design kit is ready" : "Getting your Design kit ready"}
          </p>
        </div>
        <ChatMenu onShowAround={onShowAround} onStartOver={() => setStartingOver(true)} />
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
      <KitStrip progress={progress} onOpen={(row) => pointAt(row ?? "kit", row !== null)} />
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

      <div ref={thread} hidden={topic !== null || choosing}
        onScroll={(event) => {
          const element = event.currentTarget
          nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80
        }}
        className="min-h-0 flex-1 overflow-y-auto px-5">
        <div className="flex min-h-full flex-col justify-end">
          {chat.loadFailed && (
            <p role="status" className={cn(kitStyles.sending, "pt-4 text-center text-[12px] text-slate-500")}>
              Couldn&apos;t load your earlier messages. Trying again…
            </p>
          )}
          {!chat.loading && chat.messages.length === 0 && !chat.loadFailed && (
            // The welcome is on its way (the server starts it when the chat opens).
            <ol className="py-5"><BuddyThinking /></ol>
          )}
          {chat.messages.length > 0 && <TalkMessages talk={talk} chat={chat} onAction={doAction} />}
          <FontPair talk={talk} report={report} />
        </div>
      </div>

      <footer hidden={choosing} className="shrink-0 px-4 pb-4 pt-2">
        {topic && <TopicExchange chat={chat} topicKey={topic.key} onAction={doAction} />}
        {topic && <TalkQuote key={topic.key} cycleId={cycleId} talk={talk} topic={topic} colours={colours} />}
        <form
          onSubmit={handleSubmit}
          className={cn(
            "flex items-end gap-2 rounded-[20px] border border-slate-200 bg-white py-1.5 pe-1.5 ps-3.5 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-colors",
            "focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10",
          )}
        >
          <label htmlFor="design-team-message" className="sr-only">{topic ? `Your answer: ${topic.question}` : "A message for Design Buddy"}</label>
          <textarea
            id="design-team-message"
            ref={box}
            rows={1}
            value={text}
            maxLength={topic ? MAX_ANSWER_CHARS : MAX_MESSAGE_CHARS}
            onChange={(event) => (topic ? talk.write(event.target.value) : writeMessage(event.target.value))}
            onKeyDown={handleKeyDown}
            placeholder={topic ? "Your answer, or ask about it…" : "Ask Buddy anything…"}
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
          {topic ? "Enter to send · Esc to stop" : "Enter to send · Shift + Enter for a new line"}
        </p>
      </footer>
      <StartOverSheet cycleId={cycleId} open={startingOver} onClose={() => setStartingOver(false)}
        onErased={() => { talk.cancel(); chat.reload() }} />
    </aside>
  )
}

/**
 * While a guideline question is open the thread is hidden by the page in question,
 * so the person's last typed reply about it and Buddy's answer show here, above the box.
 */
function TopicExchange({ chat, topicKey, onAction }: {
  chat: DesignChat
  topicKey: string
  onAction: (messageId: number, button: BuddyButton & { text?: string }) => void
}) {
  const messages = chat.messages
  const start = messages.findLastIndex((item) => item.actor === "user" && item.about?.question_key === topicKey)
  if (start < 0) return null
  const after = messages.slice(start + 1).filter((item) => item.actor === "buddy")
  const reply = after[after.length - 1]
  return (
    <ol className="mb-2.5 max-h-[38vh] space-y-2 overflow-y-auto" aria-label="Design Buddy about this question" aria-live="polite">
      {reply && reply.id !== null ? (
        <BuddyMessage message={reply} live={chat.liveId === reply.id} animate={chat.isFresh(reply.id)}
          pressing={chat.pressing?.messageId === reply.id ? chat.pressing.action : null}
          problem={chat.pressProblem?.messageId === reply.id ? chat.pressProblem.text : null}
          onAction={(button) => reply.id !== null && onAction(reply.id, button)} onRetry={() => reply.id !== null && chat.retryReply(reply.id)} />
      ) : chat.thinking ? <BuddyThinking /> : null}
    </ol>
  )
}

/** The ⋯ menu in the chat's header: Show me around, Start over. */
function ChatMenu({ onShowAround, onStartOver }: { onShowAround: () => void; onStartOver: () => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.stopImmediatePropagation(); setOpen(false) } }
    window.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey, true)
    }
  }, [open])
  const item = "flex w-full items-center rounded-[10px] px-3 py-2 text-start text-[13px] font-medium text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
  return (
    <div ref={root} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="More" title="More"
        className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
        <MoreHorizontal className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div role="menu" className={cn(kitStyles.sheet, "absolute end-0 top-9 z-30 w-[190px] rounded-[14px] bg-white p-1.5")}>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onShowAround() }}>Show me around</button>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onStartOver() }}>Start over…</button>
        </div>
      )}
    </div>
  )
}

/**
 * Tell the server when the kit changes (it decides whether Buddy says something). Held while the
 * person is typing, so Buddy never talks over them; sent when the box is empty again.
 */
function useKitChanges(chat: DesignChat, parts: (string | number | boolean | null | undefined)[], typing: boolean, ready: boolean): void {
  const fingerprint = kitFingerprint(parts)
  const told = useRef<string | null>(null)
  const { kitChanged } = chat
  useEffect(() => {
    if (!ready) return
    if (told.current === null) {
      // What it was when the screen opened; the server looks at that by itself on open.
      told.current = fingerprint
      return
    }
    if (typing || told.current === fingerprint) return
    told.current = fingerprint
    kitChanged()
  }, [fingerprint, typing, kitChanged, ready])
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
