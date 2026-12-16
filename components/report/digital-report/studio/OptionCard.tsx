"use client"

/**
 * The design studio's option cards: a small drawing (or icon), a name and one
 * line, in a two-column grid.
 *
 * A grid is one radio group: the current choice is checked, Tab lands on it,
 * the arrow keys move between cards and Enter or Space picks one (the
 * keyboard pattern people already know from radio buttons). Cards rise in a
 * short stagger when they appear and dip when pressed.
 *
 * With `onPreview`, resting the pointer on a card (or moving to it with the
 * keyboard) reports it, and leaving reports null: the studio tries the option
 * on the website without choosing it (2026-12-16).
 *
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import { Check } from "lucide-react"
import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import styles from "./studio.module.css"

/** One card's content. */
export interface OptionCardItem {
  key: string
  name: string
  line: string
  /** The drawing (an OptionVisual) or an icon. */
  visual: ReactNode
  /** A short note under the line ("Shown as Statement for now"). */
  note?: string
}

interface OptionGridProps {
  /** What the group is about, for screen readers ("Fonts"). */
  label: string
  items: OptionCardItem[]
  /** The checked card's key, or null when none is checked (a question not answered yet). */
  selected: string | null
  onChoose: (key: string) => void
  disabled?: boolean
  /** "sketch": a drawing above the words. "icon": a small icon beside them. */
  look?: "sketch" | "icon"
  /** A taller drawing (the style directions' tiny websites). */
  tall?: boolean
  /** The card the pointer or keyboard focus rests on (null when it leaves), for a preview. */
  onPreview?: (key: string | null) => void
}

/** Move focus between the cards with the arrow keys (two columns). */
function nextIndex(key: string, index: number, count: number, columns: number): number | null {
  if (key === "ArrowRight") return (index + 1) % count
  if (key === "ArrowLeft") return (index - 1 + count) % count
  if (key === "ArrowDown") return Math.min(count - 1, index + columns)
  if (key === "ArrowUp") return Math.max(0, index - columns)
  if (key === "Home") return 0
  if (key === "End") return count - 1
  return null
}

/**
 * A grid of option cards that works as one radio group.
 *
 * @param props see OptionGridProps
 */
export function OptionGrid({
  label, items, selected, onChoose, disabled = false, look = "sketch", tall = false, onPreview,
}: OptionGridProps) {
  /** Report the card being looked at, unless the cards are switched off. */
  function preview(key: string | null) {
    if (!disabled || key === null) onPreview?.(key)
  }

  const cards = useRef<(HTMLButtonElement | null)[]>([])
  const focusable = selected !== null && items.some((item) => item.key === selected) ? selected : items[0]?.key

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = cards.current.findIndex((card) => card === document.activeElement)
    if (index < 0) return
    const target = nextIndex(event.key, index, items.length, 2)
    if (target === null) return
    event.preventDefault()
    cards.current[target]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={label} onKeyDown={handleKey} className="grid grid-cols-2 gap-2">
      {items.map((item, index) => {
        const checked = item.key === selected
        return (
          <button
            key={item.key}
            ref={(element) => {
              cards.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={item.key === focusable ? 0 : -1}
            disabled={disabled}
            onClick={() => onChoose(item.key)}
            onPointerEnter={() => preview(item.key)}
            onPointerLeave={() => preview(null)}
            onFocus={() => preview(item.key)}
            onBlur={() => preview(null)}
            style={{ "--i": index } as CSSProperties}
            className={cn(
              styles.press,
              styles.card,
              "group relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border bg-white text-start",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-1",
              "disabled:cursor-not-allowed disabled:opacity-50",
              checked ? "border-brand ring-1 ring-brand" : "border-slate-200 hover:border-slate-300",
              look === "icon" && "flex-row items-center gap-2.5 p-2.5",
            )}
          >
            {look === "sketch" ? (
              <span className={cn("block w-full overflow-hidden border-b border-slate-100", tall ? "h-[92px]" : "h-[62px]")}>{item.visual}</span>
            ) : (
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-[10px]",
                  checked ? "bg-brand text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                {item.visual}
              </span>
            )}
            <span className={cn("block min-w-0", look === "sketch" && "px-2.5 pb-2.5 pt-2")}>
              {/* Sketch cards are narrow and their names short: one line. Icon
                  cards hold the brief's longer answers: up to two lines. */}
              <span
                data-option-name
                className={cn(
                  "block text-[13px] font-semibold leading-tight tracking-[-0.005em] text-slate-900",
                  look === "sketch" ? "truncate" : "line-clamp-2",
                )}
              >
                {item.name}
              </span>
              {item.line && (
                <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug tracking-[0.005em] text-slate-500">
                  {item.line}
                </span>
              )}
              {item.note && (
                <span className="mt-1 block text-[11px] font-medium leading-snug text-amber-700">{item.note}</span>
              )}
            </span>
            {checked && (
              <span
                aria-hidden
                className="absolute end-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-brand text-white shadow-sm"
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
