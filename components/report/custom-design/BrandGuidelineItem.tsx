"use client"

/**
 * The brand guideline row of the Design kit.
 *
 * missing → opens to add the PDF · uploading and reading → the live purple
 * island · ready → opens into a small preview of the brand (colours, logo,
 * typefaces, shapes), where every part and the big button lead to the Brand
 * board · failed → the plain reason and Try again.
 * Waiting is never turned into an error (master plan §0.4).
 *
 * Plan: Centriton/.claude/plans/design/design-kit-islands.md
 */

import { ArrowRight, BookOpen, Check, FileText, RotateCcw, Sparkles } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"

import { useBrandActions, useUploadBrandGuideline } from "@/hooks/useDesignKit"
import { useKitMaterials } from "@/hooks/useKitMaterials"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import type { BrandBoard, BrandEvent, KitRow } from "@/lib/api/customDesign"
import { isEmptyColour, shownColour } from "@/lib/colour"
import {
  brandFileProblem, brandStateLine, clock, islandHeadline, islandState, islandTallies, isWorking, normaliseHex,
  pagesSecondsLeft, pictureUrl, readStartedAt, recentFinds, timeLeftWords, type IslandStage,
} from "@/lib/designKit"
import { unanswered } from "@/lib/designTalk"
import { countWords, sizeWords } from "@/lib/kitMaterials"
import { cn } from "@/lib/utils"

import type { OpenBoard } from "./BrandBoard"
import styles from "./custom-design.module.css"
import { AddFiles, KitCard, LiveBar } from "./KitIsland"
import { isSkipped } from "./KitRows"

interface BrandGuidelineItemProps {
  cycleId: string
  row: KitRow
  open: boolean
  onToggle: () => void
  events: BrandEvent[]
  board: BrandBoard | undefined
  /** How far an upload is (0 to 1), or null when none is going. */
  sending: number | null
  onSending: (fraction: number | null) => void
  onOpenBoard: OpenBoard
}

/** The brand guideline row. */
export function BrandGuidelineItem({
  cycleId, row, open, onToggle, events, board, sending, onSending, onOpenBoard,
}: BrandGuidelineItemProps) {
  const [replacing, setReplacing] = useState(false)
  const { retry } = useBrandActions(cycleId)
  const reading = isWorking(row.state)
  const busy = reading || sending !== null
  const colours = boardColours(board)
  const picker = useBrandFile(cycleId, onSending, () => setReplacing(false))
  const materials = useKitMaterials(cycleId).data

  return (
    <KitCard
      icon={BookOpen}
      point="brand_guideline"
      skipped={row.state === "missing" && isSkipped(materials, "brand_guideline")}
      title={reading ? "Reading your brand guideline" : "Brand guideline"}
      open={open}
      onToggle={onToggle}
      tone={busy ? "working" : row.state === "ready" ? "ready" : row.state === "failed" ? "failed" : "missing"}
      line={sending !== null ? sendingWords(sending) : reading ? islandHeadline(events) : brandStateLine(row.state, row.summary, row.error)}
      peek={reading ? <ReadingClock events={events} />
        : colours.length > 0 && !busy && <ColourDots colours={colours.slice(0, 5)} />}
      live={busy && <BusyBar sending={sending} events={events} pageCount={row.page_count ?? null} hidden={open && reading} />}
      onDropFiles={busy ? undefined : (files) => { picker.choose(files[0]); setReplacing(true); if (!open) onToggle() }}
    >
      {reading ? (
        <ReadingBody events={events} pageCount={row.page_count ?? null} />
      ) : (
        <>
          {row.state === "ready" && !replacing && (
            <BrandPreview board={board} colours={colours} onOpenBoard={onOpenBoard} />
          )}
          {row.state === "failed" && !replacing && (
            <button type="button" onClick={() => retry.mutate()} disabled={retry.isPending} className={cn(styles.press, WHITE_BUTTON)}>
              <RotateCcw className="h-4 w-4" /> Try again
            </button>
          )}
          {(row.state === "missing" || replacing) && <BrandUpload picker={picker} sending={sending} />}
          {row.state !== "missing" && sending === null && (
            <button
              type="button"
              onClick={() => { picker.clear(); setReplacing(!replacing) }}
              className={cn(styles.press, "mx-auto block rounded-full px-3 py-1 text-[12px] font-medium text-white/65 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60")}
            >
              {replacing ? "Keep the current one" : "Replace with a newer guideline"}
            </button>
          )}
        </>
      )}
    </KitCard>
  )
}

const WHITE_BUTTON =
  "flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-white text-[14px] font-semibold tracking-[-0.008em] text-[#1c1856] " +
  "hover:bg-[#f1f0ff] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1c1856]"

function sendingWords(fraction: number): string {
  return fraction < 1 ? `Uploading… ${Math.round(fraction * 100)}%` : "Uploaded, about to start reading"
}

// ── Ready: a small preview of the brand ────────────────────────────────────

interface SmallColour { key: string; name: string; hex: string }

/** The guideline's colours that can be shown, in the book's order. */
function boardColours(board: BrandBoard | undefined): SmallColour[] {
  const colours: SmallColour[] = []
  for (const colour of board?.content.colours ?? []) {
    const shown = isEmptyColour(colour) ? null : shownColour(colour)
    if (shown) colours.push({ key: colour.key, name: colour.name, hex: shown.hex })
  }
  return colours
}

function ColourDots({ colours }: { colours: SmallColour[] }) {
  return (
    <span aria-hidden className="flex -space-x-1.5">
      {colours.map((colour) => (
        <span key={colour.key} className="h-5 w-5 rounded-full shadow-[0_0_0_2px_#fff,inset_0_0_0_1px_rgb(15_23_42/0.1)]" style={{ background: colour.hex }} />
      ))}
    </span>
  )
}

/** Colours, logo, typefaces, shapes and icons; each part opens the board where it lives. */
function BrandPreview({ board, colours, onOpenBoard }: {
  board: BrandBoard | undefined; colours: SmallColour[]; onOpenBoard: OpenBoard
}) {
  const brand = board?.content
  const picture = (path?: string | null) => pictureUrl(board, path)
  // A book read by an older reader may lack a list: missing means none, never a crash.
  const logo = brand?.logos?.find((item) => item.group === "main" && item.asset) ?? brand?.logos?.find((item) => item.asset)
  const face = brand?.typefaces?.find((item) => item.asset)
  const element = brand?.devices?.find((item) => item.asset)
  const questions = unanswered(brand?.unsure).length
  return (
    <>
      {!board && <p className="px-0.5 text-[12.5px] text-white/60">Laying out your brand…</p>}
      {colours.length > 0 && (
        <button type="button" onClick={() => onOpenBoard("colours")} aria-label={`See all ${colours.length} colours`}
          className={cn(styles.press, "block w-full rounded-[14px] text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70")}>
          <span className="flex h-16 overflow-hidden rounded-[14px] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]">
            {colours.slice(0, 8).map((colour) => (
              <span key={colour.key} title={`${colour.name} ${colour.hex}`} className={cn(styles.stripe, "flex-1")} style={{ background: colour.hex }} />
            ))}
          </span>
          <span className="mt-1.5 block px-0.5 text-[12px] text-white/65">{countWords(colours.length, "colour")}</span>
        </button>
      )}
      {brand && (
        <div className="grid grid-cols-2 gap-2">
          {(brand.logos?.length ?? 0) > 0 && <Tile picture={picture(logo?.asset)} words={countWords(brand.logos?.length ?? 0, "logo")} onClick={() => onOpenBoard("logo")} />}
          {(brand.typefaces?.length ?? 0) > 0 && <Tile picture={picture(face?.asset)} words={countWords(brand.typefaces?.length ?? 0, "typeface")} onClick={() => onOpenBoard("typography")} />}
          {(brand.devices?.length ?? 0) > 0 && <Tile picture={picture(element?.asset)} words={countWords(brand.devices?.length ?? 0, "brand shape")} onClick={() => onOpenBoard("elements")} />}
          {brand.icons?.present && <Tile picture={picture(brand.icons.assets?.[0])} words={brand.icons.count ? countWords(brand.icons.count, "icon") : "Icon set"} onClick={() => onOpenBoard("icons")} />}
        </div>
      )}
      <button type="button" onClick={() => onOpenBoard()} className={cn(styles.press, WHITE_BUTTON, "group")}>
        Open the Brand board
        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </button>
      {questions > 0 && (
        <button type="button" onClick={() => onOpenBoard("questions")}
          className={cn(styles.press, "block w-full rounded-[12px] bg-white/[0.08] px-3 py-2 text-start text-[12.5px] font-medium hover:bg-white/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70")}>
          {questions === 1 ? "The book left 1 question for you" : `The book left ${questions} questions for you`}
        </button>
      )}
    </>
  )
}

/** One part of the brand: its picture on white, and how many there are. */
function Tile({ picture, words, onClick }: { picture?: string; words: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cn(styles.press, styles.tile, "rounded-[14px] bg-white/[0.08] p-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70")}>
      <span className="relative block h-[72px] overflow-hidden rounded-[10px] bg-white">
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
          <img src={picture} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain p-2" />
        )}
      </span>
      <span className="block truncate px-1 pb-0.5 pt-1.5 text-[12px] text-white/75">{words}</span>
    </button>
  )
}

// ── Adding the PDF ─────────────────────────────────────────────────────────

/** The chosen PDF and sending it. Lives in the row, so closing the row keeps it. */
function useBrandFile(cycleId: string, onSending: (fraction: number | null) => void, onDone: () => void) {
  const upload = useUploadBrandGuideline(cycleId)
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [isLatest, setIsLatest] = useState(true)

  return {
    file, problem, isLatest, setIsLatest,
    clear: () => { setFile(null); setProblem(null) },
    choose: (picked: File | undefined) => {
      if (!picked) return
      const issue = brandFileProblem(picked)
      setProblem(issue)
      setFile(issue ? null : picked)
    },
    send: () => {
      if (!file || upload.isPending) return
      setProblem(null)
      onSending(0)
      upload.mutate({ file, isLatest, onProgress: onSending }, {
        onSuccess: () => { setFile(null); onDone() },
        onError: (error) => setProblem(readError(error as MutationError, "The upload didn't go through. Try again.")),
        onSettled: () => onSending(null),
      })
    },
  }
}

function BrandUpload({ picker, sending }: { picker: ReturnType<typeof useBrandFile>; sending: number | null }) {
  const { file, problem, isLatest } = picker
  if (sending !== null) return <p className="px-0.5 text-[12px] text-white/60">You can close this. The upload carries on.</p>
  return (
    <div className="space-y-2.5">
      <AddFiles accept="application/pdf,.pdf" label={file ? "Choose a different PDF" : "Add your brand guideline"} hint="PDF, up to 50 MB" onFiles={(files) => picker.choose(files[0])} />
      {file && (
        <div className={cn(styles.find, "space-y-3")}>
          <p className="flex items-center gap-2 px-0.5 text-[12.5px]">
            <FileText aria-hidden className="h-4 w-4 shrink-0 text-white/60" />
            <span dir="auto" title={file.name} className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
            <span className="shrink-0 tabular-nums text-white/60">{sizeWords(file.size)}</span>
          </p>
          <label className="flex cursor-pointer items-center gap-2 px-0.5 text-[12.5px] text-white/80">
            <input type="checkbox" checked={isLatest} onChange={(event) => picker.setIsLatest(event.target.checked)} className="h-3.5 w-3.5 accent-[#8f8bff]" />
            This is our latest brand guideline
          </label>
          <button type="button" onClick={picker.send} className={cn(styles.press, WHITE_BUTTON)}>Upload and read it</button>
        </div>
      )}
      {problem && <p role="alert" className="px-0.5 text-[12px] leading-snug text-[#ffc9c9]">{problem}</p>}
    </div>
  )
}

// ── Reading, live ──────────────────────────────────────────────────────────

const STAGE_WORDS: Record<IslandStage, string> = {
  starting: "Opening the file…",
  reading: "Looking at every page",
  pictures: "All pages read — cutting out logos, icons and brand elements",
  merging: "Putting it all together — usually 2–3 minutes",
}

const STEPS: { stage: IslandStage; label: string }[] = [
  { stage: "reading", label: "Read pages" },
  { stage: "pictures", label: "Cut out pictures" },
  { stage: "merging", label: "Put it together" },
]

/** Where each step stands: done, happening now, or still to come. */
function stepStatus(step: IslandStage, current: IslandStage): "done" | "now" | "next" {
  const order: IslandStage[] = ["starting", "reading", "pictures", "merging"]
  const a = order.indexOf(step)
  const b = order.indexOf(current === "starting" ? "reading" : current)
  if (a < b) return "done"
  return a === b ? "now" : "next"
}

/** Seconds since an ISO time, ticking every second (display only — never a time limit). */
function useElapsed(since: string | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return since ? (now - new Date(since).getTime()) / 1000 : 0
}

/** How long the read has been going, at the end of the closed row. */
function ReadingClock({ events }: { events: BrandEvent[] }) {
  const seconds = useElapsed(readStartedAt(events))
  return <span className="text-[12px] font-semibold tabular-nums text-white/85">{clock(seconds)}</span>
}

/** The slim bar under the header, so a closed row never looks frozen. */
function BusyBar({ sending, events, pageCount, hidden }: {
  sending: number | null; events: BrandEvent[]; pageCount: number | null; hidden: boolean
}) {
  if (hidden) return null
  const { fraction, determinate } = readProgress(events, pageCount)
  return (
    <div className="px-3 pb-3">
      <LiveBar determinate={sending !== null ? sending < 1 : determinate} fraction={sending ?? fraction} />
    </div>
  )
}

/** How far the current step is, when it can be counted. */
export function readProgress(events: BrandEvent[], pageCount: number | null) {
  const state = islandState(events)
  const total = state.total || pageCount || 0
  const determinate = (state.stage === "reading" || state.stage === "pictures") && total > 0
  return { state, total, determinate, fraction: determinate ? state.done / total : 0 }
}

/** The live view: steps, what is happening, and what has been found so far. */
function ReadingBody({ events, pageCount }: { events: BrandEvent[]; pageCount: number | null }) {
  const { state, total, determinate, fraction } = readProgress(events, pageCount)
  const stageElapsed = useElapsed(state.since)
  const pagesLeft = state.stage === "reading" ? pagesSecondsLeft(events) : null
  const tallies = islandTallies(events)
  const finds = recentFinds(events)
  const busyLoop = state.stage !== "reading"

  let detail = STAGE_WORDS[state.stage]
  if (determinate && state.stage === "reading") detail += `: ${state.done} of ${total}`
  if (determinate && state.stage === "pictures") detail += `: ${state.done} of ${total} sheets`
  if (pagesLeft !== null) detail += ` · ${timeLeftWords(pagesLeft)} left`
  if (state.stage === "merging" && state.since) detail += ` · ${clock(stageElapsed)}`

  return (
    <>
    <ol className="flex items-center gap-1.5" aria-label="Steps">
      {STEPS.map((step) => {
        const status = stepStatus(step.stage, state.stage)
        return (
          <li
            key={step.stage}
            aria-current={status === "now" ? "step" : undefined}
            className={cn(
              styles.step,
              status === "now" && styles.stepNow,
              "flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-semibold",
              status === "done" && "text-white/85",
              status === "next" && "text-white/40",
            )}
          >
            {status === "done" && <Check aria-hidden className="h-3 w-3 shrink-0" />}
            <span className="truncate">{step.label}</span>
          </li>
        )
      })}
    </ol>

    <div className="flex items-center gap-3">
      <div aria-hidden className={styles.flickStack}>
        <div className={styles.flickCard} />
        <div className={styles.flickCard} />
        <div key={busyLoop ? "loop" : state.done} className={cn(styles.flickCard, busyLoop ? styles.flickLoop : styles.flickTop)} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <LiveBar determinate={determinate} fraction={fraction} />
        <p className="text-[11px] leading-snug text-white/70">{detail}</p>
      </div>
    </div>

    <div>
      <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">Found so far</p>
      <div className="grid grid-cols-2 gap-1.5">
        <Tally label={tallies.colours.length === 1 ? "colour" : "colours"} count={tallies.colours.length}>
          {tallies.colours.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-0.5">
              {tallies.colours.slice(0, 10).map((hex) => (
                <span key={hex} title={hex} className="h-2.5 w-2.5 rounded-full ring-1 ring-white/25" style={{ background: hex }} />
              ))}
            </span>
          )}
        </Tally>
        <Tally label={tallies.typefaces.length === 1 ? "typeface" : "typefaces"} count={tallies.typefaces.length}>
          {tallies.typefaces.length > 0 && (
            <span className="mt-0.5 block truncate text-[10.5px] text-white/55">{tallies.typefaces.slice(0, 3).join(", ")}</span>
          )}
        </Tally>
        <Tally label={tallies.logoPages === 1 ? "page shows the logo" : "pages show the logo"} count={tallies.logoPages} />
        <Tally
          label={tallies.elements.length === 1 ? "brand element" : "brand elements"}
          count={tallies.elements.length}
        >
          {tallies.iconSets > 0 && (
            <span className="mt-0.5 block text-[10.5px] text-white/55">
              + {tallies.iconSets} icon {tallies.iconSets === 1 ? "set" : "sets"}
            </span>
          )}
        </Tally>
      </div>
    </div>

    {finds.length > 0 && (
      <div>
        <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">Just now</p>
        <ul className="space-y-1.5" aria-label="Latest finds">
          {finds.map((find) => (
            <li key={find.id} className={cn(styles.find, "flex items-center gap-2 rounded-xl bg-white/[0.08] px-2.5 py-2 text-[12px]")}>
              <Sparkles className={cn(styles.islandAccent, "h-3.5 w-3.5 shrink-0")} />
              <span className="min-w-0 flex-1 truncate">{find.content}</span>
              <FindSwatches data={find.data} />
            </li>
          ))}
        </ul>
      </div>
    )}

    <p className="text-[10.5px] leading-snug text-white/50">
      You can leave this page — the reading carries on, and nothing is lost.
    </p>
    </>
  )
}

/** One "found so far" tile: a number that pops when it changes, a label, and any extra detail. */
function Tally({ count, label, children }: { count: number; label: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.08] px-2.5 py-2">
      <p className="flex items-baseline gap-1.5">
        <span key={count} className={cn(styles.countPop, "text-[15px] font-semibold tabular-nums leading-none")}>{count}</span>
        <span className="truncate text-[10.5px] text-white/65">{label}</span>
      </p>
      {children}
    </div>
  )
}

function FindSwatches({ data }: { data: Record<string, unknown> }) {
  const hexes = (Array.isArray(data?.hex) ? (data.hex as string[]) : [])
    .map((h) => normaliseHex(String(h)))
    .filter((h): h is string => Boolean(h))
    .slice(0, 4)
  if (!hexes.length) return null
  return (
    <span className="flex shrink-0 -space-x-1">
      {hexes.map((hex) => (
        <span key={hex} className="h-3.5 w-3.5 rounded-full ring-2 ring-[#1C1856]" style={{ background: hex }} />
      ))}
    </span>
  )
}
