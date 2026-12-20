"use client"

/**
 * The chat sidebar of the full-screen preview — the UI only.
 *
 * There is no assistant behind it yet: you can type, pick a suggestion and
 * press Send, and nothing is sent, saved or answered. The words stay in the
 * box. When the assistant is built, `sendMessage` below is the one place to
 * wire it in.
 *
 * Solid, not translucent: it holds reading and typing, and the pages must
 * never show through it. It slides out to the right and comes back the same
 * way (preview.module.css); while hidden it is inert, so Tab never lands in it.
 *
 * Plan: Centriton/.claude/plans/create-design-fullscreen-preview.md
 */

import {
  ArrowUp, Calculator, Eye, FileText, LayoutTemplate, PanelRightClose, Sparkles, WandSparkles,
  type LucideIcon,
} from "lucide-react"
import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"

import { cn } from "@/lib/utils"

import styles from "./preview.module.css"

/** The tallest the message box grows before it scrolls: about six lines. */
const MAX_BOX_HEIGHT = 140

/** Ideas shown before anything is typed. Picking one only fills the box. */
const SUGGESTIONS: { icon: LucideIcon; text: string }[] = [
  { icon: FileText, text: "Summarise this page" },
  { icon: Calculator, text: "Check the numbers on this page" },
  { icon: LayoutTemplate, text: "Which pages still need a design?" },
  { icon: WandSparkles, text: "Make the cover feel more premium" },
]

interface PreviewChatPanelProps {
  /** Shown, or slid away to the right. */
  open: boolean
  onHide: () => void
  /** The name of the page on screen, or null before any page is in view. */
  onScreenTitle: string | null
}

/**
 * The chat sidebar.
 *
 * @param props see PreviewChatPanelProps
 */
export function PreviewChatPanel({ open, onHide, onScreenTitle }: PreviewChatPanelProps) {
  const [message, setMessage] = useState("")
  const box = useRef<HTMLTextAreaElement | null>(null)
  const canSend = message.trim().length > 0

  // Grow the box with its text, up to MAX_BOX_HEIGHT, then let it scroll.
  // A layout effect so the new height is set before the browser paints.
  useLayoutEffect(() => {
    fitBoxToText(box.current)
  }, [message])

  const fillBoxWithSuggestion = (text: string) => {
    setMessage(text)
    box.current?.focus()
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    sendMessage()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // The preview listens on the window for its zoom keys (Cmd + / − / 0);
    // inside the box every key belongs to the text.
    event.stopPropagation()
    // Enter sends and Shift + Enter makes a new line, like every chat. Not
    // while an input method is still composing a word (Arabic, Japanese…).
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      sendMessage()
    }
  }

  return (
    <aside
      aria-label="Assistant"
      aria-hidden={!open}
      inert={!open}
      className={cn(styles.panel, !open && styles.panelHidden, "relative z-20 flex h-full shrink-0 flex-col border-s border-slate-200/80 bg-white")}
    >
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-4">
        <span aria-hidden className={cn(styles.orb, "grid h-9 w-9 shrink-0 place-items-center rounded-full text-white")}>
          <Sparkles className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.012em] text-slate-900">Assistant</h2>
          <p className="truncate text-[12px] font-medium leading-tight tracking-[0.005em] text-slate-500">
            Ask about the report you&apos;re previewing
          </p>
        </div>
        <button
          type="button"
          onClick={onHide}
          aria-label="Hide the assistant"
          title="Hide the assistant"
          className={cn(
            styles.press,
            "grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
        >
          <PanelRightClose className="h-[18px] w-[18px]" />
        </button>
      </header>
      <div aria-hidden className="h-px shrink-0 bg-slate-200/80" />

      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        <div className="flex min-h-full flex-col justify-center py-8">
          <span aria-hidden className={cn(styles.orb, styles.rise, "mb-5 grid h-12 w-12 place-items-center rounded-2xl text-white")}>
            <Sparkles className="h-6 w-6" />
          </span>
          <h3 className={cn(styles.rise, "text-[19px] font-semibold leading-[1.2] tracking-[-0.018em] text-slate-900")}>
            Ask anything about this report
          </h3>
          <p className={cn(styles.rise, "mt-1.5 text-[13.5px] leading-[1.5] text-slate-500")}>
            Get a page explained, check its figures, or ask for a change to the design.
          </p>

          <ul className="mt-6 space-y-2" aria-label="Suggestions">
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
      </div>

      <footer className="shrink-0 px-4 pb-4 pt-2">
        {onScreenTitle && (
          <p className="mb-2 flex min-w-0 max-w-full items-center gap-1.5 text-[12px] font-medium text-slate-500">
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1">
              <Eye aria-hidden className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="shrink-0">On screen:</span>
              <span dir="auto" className="min-w-0 truncate text-slate-700">{onScreenTitle}</span>
            </span>
          </p>
        )}
        <form
          onSubmit={handleSubmit}
          className={cn(
            "flex items-end gap-2 rounded-[20px] border border-slate-200 bg-white py-1.5 pe-1.5 ps-3.5 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-colors",
            "focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10",
          )}
        >
          <label htmlFor="preview-assistant-message" className="sr-only">A message for the assistant</label>
          <textarea
            id="preview-assistant-message"
            ref={box}
            rows={1}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about this report…"
            dir="auto"
            aria-describedby="preview-assistant-help"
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
        <p id="preview-assistant-help" className="mt-1.5 px-1 text-[11.5px] text-slate-400">
          Enter to send · Shift + Enter for a new line
        </p>
      </footer>
    </aside>
  )
}

/**
 * Send the typed message. Nothing yet: the assistant is not built, so this
 * deliberately does nothing and the text stays in the box.
 */
function sendMessage(): void {
  // Wire the assistant in here.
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
