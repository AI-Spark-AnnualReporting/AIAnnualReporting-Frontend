"use client"

/**
 * What a question is about, above the text box: the whole page of the book, edge
 * to edge and never cropped, with the spots in question marked A, B…; below it,
 * each spot as a clean paint chip in the colour it has on the page. Clicking a
 * chip sets that colour.
 *
 * Plan: Centriton/.claude/plans/design/answer-in-chat.md
 */

import { Maximize2, Pipette } from "lucide-react"
import { useEffect, useState, type CSSProperties } from "react"

import type { BrandBoard, BrandColour } from "@/lib/api/customDesign"
import { shownColour } from "@/lib/colour"
import { letterSpots, mainColour, usableBox, type Box, type LetterMeaning, type OpenQuestion } from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import { SheetViewer } from "./BrandBoard"
import styles from "./custom-design.module.css"

export const letterOf = (index: number) => String.fromCharCode(65 + index)

/** One colour a question is about, and where the book shows it. */
export interface AskedColour {
  colour: BrandColour
  letter: string
  /** Its spot on the page, when the book's page and place are known. */
  spot: { sheet: number; src: string; region: Box } | null
}

/** The colours in question, lettered, each with its spot. */
export function askedColours(board: BrandBoard | undefined, colours: BrandColour[]): AskedColour[] {
  return colours.map((colour, index) => {
    const region = usableBox(colour.swatch?.box)
    const image = colour.swatch ? board?.content.sheets?.[String(colour.swatch.sheet)]?.image : undefined
    const src = image ? board?.urls[image] : undefined
    return { colour, letter: letterOf(index), spot: region && src && colour.swatch ? { sheet: colour.swatch.sheet, src, region } : null }
  })
}

/** What each letter on screen stands for; only colours marked on the page have one. */
export function letterMeanings(asked: AskedColour[], seen: Record<string, string>): LetterMeaning[] {
  return asked.filter((item) => item.spot).map(({ colour, letter }) => ({
    letter, key: colour.key, name: colour.name, role: colour.role ?? "", looks_like: shownColour(colour)?.hex ?? seen[colour.key] ?? "",
  }))
}

interface TalkStageProps {
  board: BrandBoard
  topic: OpenQuestion
  asked: AskedColour[]
  /** What each colour looks like on the page, by its key; "" when that couldn't be read. */
  seen: Record<string, string>
  onPick: (colour: BrandColour) => void
}

export function TalkStage({ board, topic, asked, seen, onPick }: TalkStageProps) {
  const pages = (topic.sheets ?? []).flatMap((sheet) => {
    const info = board.content.sheets?.[String(sheet)]
    const src = info?.image ? board.urls[info.image] : undefined
    return src ? [{ sheet, src, label: info?.label ?? `sheet ${sheet}` }] : []
  }).slice(0, 4)
  const [chosen, setChosen] = useState(0)
  const [viewing, setViewing] = useState(false)
  const [hot, setHot] = useState<string | null>(null)
  // Height over width, known once the picture has loaded.
  const [ratio, setRatio] = useState<number | null>(null)
  const page = pages[chosen]
  const spots = asked.flatMap((item) => (item.spot && item.spot.sheet === page?.sheet ? [{ ...item, spot: item.spot }] : []))

  // Worked out at a usual width and placed in percent, so it holds at any size.
  const letters = letterSpots(spots.map((item) => item.spot.region), 440, 440 * (ratio ?? 0.56))

  // No picture of the page: the question itself takes the space.
  if (!page) {
    return (
      <p dir="auto" className={cn(styles.stagePart, "grid h-full place-items-center px-3 text-center text-[24px] font-semibold leading-[1.28] tracking-[-0.022em] text-slate-900 [overflow-wrap:anywhere]")}>
        {topic.question}
      </p>
    )
  }

  return (
    <div className={cn("flex min-h-full flex-col gap-3", spots.length === 0 && "justify-center")}>
      <figure className={cn(styles.stagePart, "shrink-0")}>
        {/* As wide as the chat, unless that would make a tall page run out of sight. */}
        <div className={cn(styles.stagePage, !ratio && styles.stageLoading, "relative mx-auto overflow-hidden rounded-[14px] bg-white")}
          style={ratio ? { width: `min(100%, calc((100cqh - ${spots.length > 0 ? 142 : 40}px) / ${ratio}))` } : { aspectRatio: "16 / 9" }}>
          <button type="button" onClick={() => setViewing(true)} aria-label={`Open ${page.label} large`}
            className="block w-full cursor-zoom-in focus-visible:outline-none">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
            <img key={page.src} src={page.src} alt={`${page.label} of your brand guideline`} draggable={false} className="block h-auto w-full select-none"
              onLoad={(event) => setRatio(event.currentTarget.naturalHeight / event.currentTarget.naturalWidth)} />
          </button>
          {ratio && spots.map(({ letter, spot: { region: [left, top, right, bottom] } }) => (
            <span key={letter} aria-hidden className={cn(styles.mark, hot === letter && styles.markHot, "pointer-events-none absolute")}
              style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%` }}>
            </span>
          ))}
          {/* Above every outline, so no other spot's line runs through a letter. */}
          {ratio && spots.map(({ letter }, index) => (
            <Letter key={letter} className={styles.markLetter} at={{ left: `${(letters[index].x / 440) * 100}%`, top: `${(letters[index].y / (440 * ratio)) * 100}%` }}>{letter}</Letter>
          ))}
        </div>
        <figcaption className="mt-2 flex items-center gap-1 px-0.5 text-[12px] text-slate-500">
          <span className="flex min-w-0 flex-1 flex-wrap gap-1">
            {pages.length === 1 ? <span>{page.label} of your guideline</span> : pages.map((other, index) => (
              <button key={other.sheet} type="button" aria-pressed={index === chosen} onClick={() => { setChosen(index); setRatio(null) }}
                className={cn(styles.press, "rounded-full px-2.5 py-1 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
                  index === chosen ? "bg-slate-900 text-white" : "bg-slate-900/[0.05] text-slate-600 hover:bg-slate-900/[0.1]")}>
                {other.label}
              </button>
            ))}
          </span>
          <button type="button" onClick={() => setViewing(true)}
            className={cn(styles.press, "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 font-semibold text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50")}>
            <Maximize2 aria-hidden className="h-3 w-3" /> Open large
          </button>
        </figcaption>
      </figure>

      {spots.length > 0 && (
        <div className="grid max-h-[300px] min-h-[92px] flex-1 gap-2.5" style={{ gridTemplateColumns: `repeat(${spots.length}, minmax(0, 1fr))` }}>
          {spots.map(({ colour, letter, spot }) => (
            <button key={colour.key} type="button" onClick={() => onPick(colour)} title={colour.role}
              onPointerEnter={() => setHot(letter)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(letter)} onBlur={() => setHot(null)}
              aria-label={`${letter}: set the colour of ${colour.name}. ${colour.role ?? ""}`}
              className={cn(styles.press, styles.stagePart, styles.close, "group flex min-w-0 flex-col overflow-hidden rounded-[16px] bg-white text-start focus-visible:outline-none")}>
              <span aria-hidden className={cn(styles.closePicture, "relative block min-h-[40px] w-full flex-1 overflow-hidden")}
                style={{ background: shownColour(colour)?.hex || seen[colour.key] || undefined }}>
                {/* Only when its colour couldn't be read: the page itself, magnified (soft, but better than nothing). */}
                {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
                {ratio && !shownColour(colour) && seen[colour.key] === "" && <img src={spot.src} alt="" draggable={false} className="absolute max-w-none" style={closeStyle(spot.region, ratio)} />}
                <Letter className="absolute start-2.5 top-2.5">{letter}</Letter>
              </span>
              <span className="block shrink-0 px-3 pb-2.5 pt-2">
                <span className="flex items-center gap-1.5">
                  <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-900">{colour.name || "This colour"}</span>
                  <Pipette aria-hidden className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-brand" />
                </span>
                <span className="block truncate text-[11.5px] text-slate-500">
                  {shownColour(colour)?.hex ?? (seen[colour.key] ? `Looks like ${seen[colour.key]}` : "Set its colour")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {viewing && <SheetViewer board={board} sheet={page.sheet} onClose={() => setViewing(false)} />}
    </div>
  )
}

function Letter({ children, className, at }: { children: string; className?: string; at?: CSSProperties }) {
  return <span aria-hidden style={at} className={cn(styles.letter, "grid h-6 w-6 place-items-center rounded-full text-[12px] font-bold", className)}>{children}</span>
}

/** Places the page so one region covers its card, from the region's top. `cq` units are the card's own size. */
function closeStyle([left, top, right, bottom]: Box, ratio: number): CSSProperties {
  const wide = right - left
  const high = bottom - top
  const width = `max(${100 / wide}cqw, ${100 / (high * ratio)}cqh)`
  return { width, left: `calc(50cqw - ${(left + right) / 2} * ${width})`, top: `calc(${-top * ratio} * ${width})` }
}

/** Fetches the pages of the open questions ahead of time, so each is there when its question is. */
export function usePagesReady(board: BrandBoard | undefined, questions: OpenQuestion[]): void {
  const sources = questions.slice(0, 12).flatMap((question) => (question.sheets ?? []).slice(0, 4).flatMap((sheet) => {
    const image = board?.content.sheets?.[String(sheet)]?.image
    return image && board?.urls[image] ? [board.urls[image]] : []
  })).join("\n")
  useEffect(() => {
    if (!sources) return
    const pictures = sources.split("\n").map((source) => {
      const picture = new Image()
      picture.fetchPriority = "low"
      picture.src = source
      return picture
    })
    return () => pictures.forEach((picture) => { if (!picture.complete) picture.src = "" })
  }, [sources])
}

/** What each colour with no code looks like on its page, read from the page's pixels; "" when it can't be. By colour key. */
export function useSeenColours(asked: AskedColour[]): Record<string, string> {
  const [seen, setSeen] = useState<Record<string, string>>({})
  const wanted = asked.filter((item) => item.spot && !shownColour(item.colour))
  const signature = wanted.map((item) => `${item.colour.key}@${item.spot?.src}`).join("|")
  useEffect(() => {
    if (!signature) return
    let current = true
    const look = async () => {
      const found: Record<string, string> = {}
      for (const { colour, spot } of wanted) {
        // Only a helpful start for the picker, so a page that can't be read is no error.
        found[colour.key] = (spot && await colourAt(spot.src, spot.region).catch(() => null)) || ""
      }
      if (current) setSeen(found)
    }
    void look()
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `signature` says exactly when `wanted` changes
  }, [signature])
  return seen
}

/** The main colour of one region of a page picture. */
async function colourAt(src: string, [left, top, right, bottom]: Box): Promise<string | null> {
  const response = await fetch(src)
  if (!response.ok) return null
  const picture = await createImageBitmap(await response.blob())
  // A little inside the region, so its edges and neighbours don't count.
  const inset = { x: (right - left) * 0.1, y: (bottom - top) * 0.05 }
  const width = Math.max(1, Math.round((right - left - 2 * inset.x) * picture.width))
  const height = Math.max(1, Math.round((bottom - top - 2 * inset.y) * picture.height))
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  context?.drawImage(picture, (left + inset.x) * picture.width, (top + inset.y) * picture.height, width, height, 0, 0, width, height)
  picture.close()
  return context ? mainColour(context.getImageData(0, 0, width, height).data) : null
}
