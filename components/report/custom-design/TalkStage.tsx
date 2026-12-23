"use client"

/**
 * The stage: while a question is being answered, the space above the text box
 * shows the page it is about. The page arrives whole, then the view glides in to
 * the exact spots in question, marked A, B… to match the answer buttons. Clicking
 * goes between the whole page and the close-up.
 *
 * Plan: Centriton/.claude/plans/design/answer-in-chat.md
 */

import { Maximize2, ZoomIn, ZoomOut } from "lucide-react"
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react"

import type { BrandBoard, BrandColour } from "@/lib/api/customDesign"
import { closeUp, usableBox, wholePage, type Box, type OpenQuestion } from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import { SheetViewer } from "./BrandBoard"
import styles from "./custom-design.module.css"

/** Room kept clear for the bar along the bottom. */
const BAR = 52
/** How long the whole page shows before the view moves in. */
const LOOK_FIRST_MS = 420

export const letterOf = (index: number) => String.fromCharCode(65 + index)

export interface AskedColour {
  colour: BrandColour
  letter: string
}

interface TalkStageProps {
  board: BrandBoard
  topic: OpenQuestion
  /** The colours in question, lettered. */
  asked: AskedColour[]
  /** The letter being pointed at, here or on the buttons. */
  hot: string | null
  onHot: (letter: string | null) => void
  onPick: (colour: BrandColour) => void
}

/** The page a question is about, close up. */
export function TalkStage({ board, topic, asked, hot, onHot, onPick }: TalkStageProps) {
  const pages = (topic.sheets ?? []).flatMap((sheet) => {
    const info = board.content.sheets?.[String(sheet)]
    const src = info?.image ? board.urls[info.image] : undefined
    return src ? [{ sheet, src, label: info?.label ?? `sheet ${sheet}` }] : []
  }).slice(0, 4)
  const [chosen, setChosen] = useState(0)
  const [viewing, setViewing] = useState(false)
  const page = pages[chosen]

  // No picture of the page: the question itself takes the stage.
  if (!page) {
    return (
      <div className={cn(styles.stageBox, "grid h-full place-items-center p-7")}>
        <p dir="auto" className="text-center text-[22px] font-semibold leading-[1.3] tracking-[-0.02em] text-white [overflow-wrap:anywhere]">{topic.question}</p>
      </div>
    )
  }
  return (
    <>
      {/* Keyed by page, so each one arrives whole and is then moved into. */}
      <Page key={page.sheet} page={page} asked={asked.filter(({ colour }) => colour.swatch?.sheet === page.sheet)} hot={hot} onHot={onHot} onPick={onPick}
        onExpand={() => setViewing(true)}
        others={pages.length > 1 && pages.map((other, index) => (
          <button key={other.sheet} type="button" onClick={() => setChosen(index)} aria-pressed={index === chosen}
            className={cn(styles.press, "h-7 rounded-full px-2.5 text-[12px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
              index === chosen ? "bg-white text-[#1c1856]" : "text-white/75 hover:bg-white/10")}>
            {other.label}
          </button>
        ))} />
      {viewing && <SheetViewer board={board} sheet={page.sheet} onClose={() => setViewing(false)} />}
    </>
  )
}

interface PageProps extends Pick<TalkStageProps, "asked" | "hot" | "onHot" | "onPick"> {
  page: { sheet: number; src: string; label: string }
  others: ReactNode
  onExpand: () => void
}

function Page({ page, asked, hot, onHot, onPick, others, onExpand }: PageProps) {
  const box = useRef<HTMLDivElement | null>(null)
  const [stage, setStage] = useState<{ width: number; height: number } | null>(null)
  const [picture, setPicture] = useState<{ width: number; height: number } | null>(null)
  const [close, setClose] = useState(false)
  // Where the user clicked, for a page with no marked spots.
  const [spot, setSpot] = useState<Box | null>(null)
  const marks = asked.flatMap(({ colour, letter }) => {
    const region = usableBox(colour.swatch?.box)
    return region ? [{ colour, letter, region }] : []
  })
  const regions = marks.length > 0 ? marks.map((mark) => mark.region) : spot ? [spot] : []

  useEffect(() => {
    const element = box.current
    if (!element) return
    const watcher = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }))
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [])

  // The move that says "look here": once, after the whole page has been seen.
  const canMoveIn = picture !== null && marks.length > 0
  useEffect(() => {
    if (!canMoveIn) return
    const timer = window.setTimeout(() => setClose(true), LOOK_FIRST_MS)
    return () => window.clearTimeout(timer)
  }, [canMoveIn])

  const place = stage && picture && (close && regions.length > 0 ? closeUp(stage, picture, regions, BAR) : wholePage(stage, picture, BAR))
  // The page is laid out at its whole size and scaled from there, so moving in is one smooth transform.
  const base = stage && picture ? wholePage(stage, picture, BAR).width : 0
  const scale = place ? place.width / base : 1

  const toggle = (event: MouseEvent<HTMLElement>) => {
    if (marks.length === 0 && !close) {
      const shown = event.currentTarget.getBoundingClientRect()
      // The keyboard has no point to zoom to: use the middle.
      const x = event.detail === 0 ? 0.5 : (event.clientX - shown.left) / shown.width
      const y = event.detail === 0 ? 0.5 : (event.clientY - shown.top) / shown.height
      setSpot([Math.max(0, x - 0.17), Math.max(0, y - 0.17), Math.min(1, x + 0.17), Math.min(1, y + 0.17)])
    }
    setClose(!close)
  }

  return (
    <div ref={box} className={cn(styles.stageBox, "relative h-full overflow-hidden")}>
      <div
        className={cn(styles.stagePage, place && styles.stagePageIn, "absolute left-0 top-0")}
        style={place && picture ? {
          width: base, height: base * (picture.height / picture.width),
          transform: `translate(${place.x}px, ${place.y}px) scale(${scale})`, ["--back" as string]: 1 / scale,
        } : undefined}
      >
        <button type="button" onClick={toggle} aria-label={close ? `Show all of ${page.label}` : `Look closer at ${page.label}`}
          className={cn("absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", close ? "cursor-zoom-out" : "cursor-zoom-in")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
          <img src={page.src} alt={`${page.label} of your brand guideline`} draggable={false} className="h-full w-full select-none"
            onLoad={(event) => setPicture({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
        </button>
        {marks.map(({ colour, letter, region: [left, top, right, bottom] }) => (
          <button key={letter} type="button" onClick={() => onPick(colour)} onPointerEnter={() => onHot(letter)} onPointerLeave={() => onHot(null)}
            title={colour.role || colour.name} aria-label={`${letter}: set the colour of ${colour.name}`}
            className={cn(styles.mark, close && styles.markIn, hot === letter && styles.markHot, "absolute")}
            style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%` }}>
            <span aria-hidden className={cn(styles.markLetter, "grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold")}>{letter}</span>
          </button>
        ))}
      </div>

      <div className={cn(styles.stageBar, "absolute inset-x-2.5 bottom-2.5 flex h-9 items-center gap-1 rounded-full pe-1 ps-1 text-white")}>
        <div className={cn(styles.strip, "flex min-w-0 flex-1 gap-0.5 overflow-x-auto")}>
          {others || <span className="truncate px-2.5 text-[12px] font-semibold tabular-nums text-white/85">{page.label}</span>}
        </div>
        {regions.length > 0 && (
          <button type="button" onClick={() => setClose(!close)}
            className={cn(styles.press, "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white")}>
            {close ? <ZoomOut aria-hidden className="h-3.5 w-3.5" /> : <ZoomIn aria-hidden className="h-3.5 w-3.5" />}
            {close ? "Whole page" : "Close-up"}
          </button>
        )}
        <button type="button" onClick={onExpand} aria-label={`Open ${page.label} large`} title="Open large"
          className={cn(styles.press, "grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white")}>
          <Maximize2 aria-hidden className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

/** A swatch cut straight from the page, for a colour the book gives no code for. */
export function pageSwatch(board: BrandBoard, colour: BrandColour): { backgroundImage: string; backgroundSize: string; backgroundPosition: string } | null {
  const region = usableBox(colour.swatch?.box)
  const image = colour.swatch ? board.content.sheets?.[String(colour.swatch.sheet)]?.image : undefined
  const src = image ? board.urls[image] : undefined
  if (!region || !src) return null
  const [left, top, right, bottom] = region
  const at = (start: number, size: number) => (size >= 1 ? 0 : (start / (1 - size)) * 100)
  return {
    backgroundImage: `url("${src}")`,
    backgroundSize: `${100 / (right - left)}% ${100 / (bottom - top)}%`,
    backgroundPosition: `${at(left, right - left)}% ${at(top, bottom - top)}%`,
  }
}
