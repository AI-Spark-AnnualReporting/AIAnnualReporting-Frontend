"use client"

/**
 * Start over: "What should I erase?" One tick per thing; the chat is ticked to
 * begin with. The brand guideline (and what was read from it), the fonts and the
 * report's content always stay, and the sheet says so. Answers to the guideline's
 * questions belong to the company, so that tick says every report loses them.
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §8
 */

import { useEffect, useRef, useState } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { customDesignApi, type Erasable } from "@/lib/api/customDesign"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"
import { Overlay } from "./Overlay"

const CHOICES: { key: Erasable; name: string; note?: string }[] = [
  { key: "chat", name: "Our chat", note: "Messages, button presses and skipped items. Buddy starts again with a fresh welcome." },
  { key: "font_choices", name: "Your font choices for this report" },
  { key: "brief", name: "This report's design brief", note: "The typed brief and any brief files." },
  { key: "references", name: "This report's references" },
  { key: "last_year_link", name: "Last year's report", note: "It is found again by itself among your uploaded reports." },
  { key: "answers", name: "Your answers to the guideline's questions", note: "These belong to your company: every report's answers go." },
]

interface StartOverSheetProps {
  cycleId: string
  open: boolean
  onClose: () => void
  /** After the erase: what was erased. */
  onErased: (erased: Erasable[]) => void
}

/** The sheet. */
export function StartOverSheet({ cycleId, open, onClose, onErased }: StartOverSheetProps) {
  const [picked, setPicked] = useState<Erasable[]>(["chat"])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const first = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    first.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, busy, onClose])

  if (!open) return null

  const toggle = (key: Erasable) => setPicked((all) => (all.includes(key) ? all.filter((item) => item !== key) : [...all, key]))

  const erase = async () => {
    if (picked.length === 0 || busy) return
    setBusy(true)
    setProblem(null)
    try {
      const done = await customDesignApi.startOver(cycleId, picked)
      onErased(done.erased)
      setPicked(["chat"])
      onClose()
    } catch (error) {
      setProblem(readError(error as MutationError, "Nothing was erased. Try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Overlay>
      <div className="fixed inset-0 grid place-items-center bg-slate-900/25 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
        <div role="dialog" aria-modal="true" aria-labelledby="start-over-title" className={cn(styles.sheet, "w-full max-w-[440px] rounded-[22px] bg-white p-5")}>
          <h2 id="start-over-title" className="text-[17px] font-semibold tracking-[-0.014em] text-slate-900">What should I erase?</h2>
          <p className="mt-1 text-[13px] leading-[1.5] text-slate-500">Tick what goes. Nothing else is touched.</p>
          <ul className="mt-4 space-y-1">
            {CHOICES.map((choice, index) => (
              <li key={choice.key}>
                <label className="flex cursor-pointer items-start gap-3 rounded-[12px] px-2 py-2 hover:bg-slate-50">
                  <input ref={index === 0 ? first : undefined} type="checkbox" checked={picked.includes(choice.key)} onChange={() => toggle(choice.key)}
                    disabled={busy} className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--color-brand)]" />
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-medium text-slate-900">{choice.name}</span>
                    {choice.note && <span className={cn("block text-[12px] leading-snug", choice.key === "answers" ? "text-amber-700" : "text-slate-500")}>{choice.note}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-[12px] bg-slate-50 px-3 py-2 text-[12px] leading-snug text-slate-500">
            Always kept: your brand guideline and what was read from it, your fonts, and the report&apos;s content.
          </p>
          {problem && <p role="alert" className="mt-3 text-[12.5px] text-red-600">{problem}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={busy}
              className={cn(styles.press, "h-9 rounded-full px-4 text-[13px] font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50")}>
              Cancel
            </button>
            <button type="button" onClick={() => void erase()} disabled={busy || picked.length === 0}
              className={cn(styles.press, "h-9 rounded-full border border-red-300 px-4 text-[13px] font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-50")}>
              {busy ? <span className={styles.sending}>Erasing…</span> : "Erase selected"}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  )
}
