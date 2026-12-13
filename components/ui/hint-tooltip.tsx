"use client"

/**
 * A small dark tooltip that explains a control.
 *
 * Shows on hover AND on keyboard focus (the browser's own title= hint does
 * neither reliably, and is slow and small), hides on Escape, and is tied to
 * its control with aria-describedby so a screen reader reads it too.
 * Positioned with logical sides (start / end), so it sits right in Arabic.
 *
 * Works around a disabled button too: the hover is caught by the wrapper,
 * not the button, so a greyed-out control can still say why it is greyed out.
 */

import * as React from "react"

import { cn } from "@/lib/utils"

export function HintTooltip({
  text,
  children,
  align = "end",
  className,
}: {
  /** What the tooltip says. Nothing shows when empty. */
  text: string
  /** The control it explains: one element. */
  children: React.ReactElement<{ "aria-describedby"?: string }>
  /** Which edge of the control the bubble lines up with. */
  align?: "start" | "end"
  className?: string
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const show = () => setOpen(true)
  const hide = () => setOpen(false)
  const control = text
    ? React.cloneElement(children, { "aria-describedby": id })
    : children

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === "Escape") hide()
      }}
    >
      {control}
      {text && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "pointer-events-none absolute top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md",
            "bg-slate-900 px-3 py-2 text-start text-[11.5px] font-normal leading-snug text-white shadow-lg",
            "transition-opacity duration-150",
            align === "end" ? "end-0" : "start-0",
            open ? "visible opacity-100 delay-150" : "invisible opacity-0",
            className,
          )}
        >
          {text}
        </span>
      )}
    </span>
  )
}
