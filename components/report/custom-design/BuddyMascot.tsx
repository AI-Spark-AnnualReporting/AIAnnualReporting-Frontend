"use client"

/**
 * The three small characters of the Custom Design screen, drawn in code:
 * - Design Buddy, the neutral guide: a soft rounded square with two dot eyes.
 * - The creative director: a circle with a small spark (ideas and story).
 * - The art director: a square split into a little grid (look and layout).
 *
 * Minimal on purpose: they sit beside words and never compete with them. Buddy
 * blinks now and then and bobs while thinking; the directors are still. Reduced
 * motion keeps them all still.
 * Plan: Centriton/.claude/plans/design/design-buddy-welcome.md §3
 */

import { useId } from "react"

import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"

export type Mascot = "buddy" | "creative_director" | "art_director"

interface BuddyMascotProps {
  who?: Mascot
  /** Width and height in px. */
  size?: number
  thinking?: boolean
  /** Greyed: not working yet. */
  dim?: boolean
  className?: string
}

/** One of the three characters. Decorative: the words beside it say who it is. */
export function BuddyMascot({ who = "buddy", size = 28, thinking = false, dim = false, className }: BuddyMascotProps) {
  return (
    <span aria-hidden className={cn("inline-grid shrink-0 place-items-center", thinking && styles.buddyThinking, dim && "opacity-45 grayscale", className)}
      style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size} height={size} focusable="false">
        {who === "buddy" && <BuddyShape />}
        {who === "creative_director" && <CreativeDirectorShape />}
        {who === "art_director" && <ArtDirectorShape />}
      </svg>
    </span>
  )
}

function Eyes({ y = 15, gap = 6, colour = "#ffffff", blink = false }: { y?: number; gap?: number; colour?: string; blink?: boolean }) {
  return (
    <g className={blink ? styles.buddyEyes : undefined}>
      <circle cx={16 - gap / 2} cy={y} r="1.9" fill={colour} />
      <circle cx={16 + gap / 2} cy={y} r="1.9" fill={colour} />
    </g>
  )
}

function BuddyShape() {
  // Its own id each time: several Buddies can be on the screen at once.
  // React's ids hold ":" or "«»", which a url(#…) reference can't carry.
  const face = `buddy-face-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  return (
    <>
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6d6af0" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="26" height="26" rx="9" fill={`url(#${face})`} />
      <rect x="3" y="3" width="26" height="13" rx="9" fill="#ffffff" opacity="0.08" />
      <Eyes blink />
      <path d="M13 20.2c1.6 1.2 4.4 1.2 6 0" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.9" />
    </>
  )
}

function CreativeDirectorShape() {
  return (
    <>
      <circle cx="16" cy="17" r="12" fill="#f4a63b" />
      <path d="M24.5 3.5l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" fill="#f4a63b" />
      <Eyes y={17} colour="#5b3a07" />
    </>
  )
}

function ArtDirectorShape() {
  return (
    <>
      <rect x="4" y="4" width="24" height="24" rx="5" fill="#1f9d8b" />
      <path d="M16 4v24M4 16h24" stroke="#ffffff" strokeWidth="1.2" opacity="0.35" />
      <Eyes y={16} colour="#ffffff" />
    </>
  )
}
