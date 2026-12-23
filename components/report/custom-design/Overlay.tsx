"use client"

/**
 * Puts a popup above the whole Custom Design screen. Opened from the chat, a popup
 * would otherwise be trapped in the chat's layer, with the toolbars and the kit
 * drawn over it.
 */

import type { ReactNode } from "react"
import { createPortal } from "react-dom"

const OVERLAY_ID = "custom-design-overlays"

/** Where popups are drawn: last in the screen, above everything in it. */
export function OverlayRoot() {
  return <div id={OVERLAY_ID} className="relative z-50" />
}

/** Its children, drawn above the screen. Only used after a click, so the page is always there. */
export function Overlay({ children }: { children: ReactNode }) {
  const root = document.getElementById(OVERLAY_ID)
  return root ? createPortal(children, root) : children
}
