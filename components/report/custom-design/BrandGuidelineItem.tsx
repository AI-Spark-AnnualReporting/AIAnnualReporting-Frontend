"use client"

/**
 * The brand guideline row of the Design kit — the only working row in slice B1.
 *
 * missing → click opens the upload area · uploading → real progress ·
 * reading → a pill that grows like the iPhone's Dynamic Island into a live view
 * of what's happening · ready → click shows the Brand board in the centre ·
 * failed → the plain reason and Try again. Replace is always one click away.
 * Waiting is never turned into an error (master plan §0.4).
 *
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { AlertCircle, Check, ChevronRight, FileUp, RotateCcw, Sparkles } from "lucide-react"
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { useBrandActions, useBrandEvents, useUploadBrandGuideline } from "@/hooks/useDesignKit"
import type { KitRow } from "@/lib/api/customDesign"
import {
  brandFileProblem, brandStateLine, clock, isWorking, islandHeadline, islandState, islandTallies, normaliseHex,
  pagesSecondsLeft, readStartedAt, recentFinds, timeLeftWords, type IslandStage,
} from "@/lib/designKit"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"

interface BrandGuidelineItemProps {
  cycleId: string
  row: KitRow
  onOpenBoard: () => void
}

/**
 * The brand guideline row.
 *
 * @param props see BrandGuidelineItemProps
 */
export function BrandGuidelineItem({ cycleId, row, onOpenBoard }: BrandGuidelineItemProps) {
  const [uploadOpen, setUploadOpen] = useState(false)
  const [islandOpen, setIslandOpen] = useState(false)
  const working = isWorking(row.state)
  const events = useBrandEvents(cycleId, row.document_id, working)
  const { retry } = useBrandActions(cycleId)

  const showUpload = row.state === "missing" || uploadOpen

  return (
    <div className="space-y-2">
      {row.state === "missing" || row.state === "failed" || row.state === "ready" ? (
        <button
          type="button"
          onClick={() => (row.state === "ready" ? onOpenBoard() : setUploadOpen((v) => !v))}
          className={cn(
            styles.press,
            "group flex w-full items-start gap-3 rounded-2xl border bg-white px-3 py-3 text-start",
            row.state === "failed" ? "border-red-200" : "border-slate-200/90 hover:border-slate-300",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          )}
          aria-expanded={row.state !== "ready" ? showUpload : undefined}
        >
          <StateIcon state={row.state} />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold tracking-[-0.006em] text-slate-900">Brand guideline</span>
            <span className={cn("mt-0.5 block text-[12px] leading-snug",
              row.state === "failed" ? "text-red-600" : "text-slate-500")}>
              {brandStateLine(row.state, row.summary, row.error)}
            </span>
          </span>
          {row.state === "ready" && (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
          )}
        </button>
      ) : (
        <ReadingIsland
          open={islandOpen}
          onToggle={() => setIslandOpen((v) => !v)}
          events={events}
          pageCount={row.page_count ?? null}
        />
      )}

      {row.state === "failed" && (
        <button
          type="button"
          onClick={() => retry.mutate()}
          disabled={retry.isPending}
          className={cn(styles.press, "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold text-brand hover:bg-brand/[0.06]")}
        >
          <RotateCcw className="h-3.5 w-3.5" /> Try again
        </button>
      )}

      {(row.state === "ready" || row.state === "failed") && !uploadOpen && (
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className={cn(styles.press, "ms-1 text-[12px] font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline")}
        >
          Replace with a newer guideline
        </button>
      )}

      {showUpload && !working && (
        <UploadArea cycleId={cycleId} onDone={() => setUploadOpen(false)} replacing={row.state !== "missing"} />
      )}
    </div>
  )
}

function StateIcon({ state }: { state: KitRow["state"] }) {
  if (state === "ready") {
    return (
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
    )
  }
  if (state === "failed") {
    return <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-500" />
  }
  return (
    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand/[0.08] text-brand">
      <FileUp className="h-3.5 w-3.5" />
    </span>
  )
}

// ── Upload ─────────────────────────────────────────────────────────────────

function UploadArea({ cycleId, onDone, replacing }: { cycleId: string; onDone: () => void; replacing: boolean }) {
  const upload = useUploadBrandGuideline(cycleId)
  const input = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [isLatest, setIsLatest] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState(0)

  const choose = (picked: File | null | undefined) => {
    if (!picked) return
    const issue = brandFileProblem(picked)
    setProblem(issue)
    setFile(issue ? null : picked)
  }

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    choose(event.dataTransfer.files?.[0])
  }

  const send = () => {
    if (!file || upload.isPending) return
    setProgress(0)
    upload.mutate(
      { file, isLatest, onProgress: setProgress },
      {
        onSuccess: () => { setFile(null); onDone() },
        onError: (err) => setProblem(readError(err as MutationError, "The upload didn't go through. Try again.")),
      },
    )
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-3">
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          styles.dropZone, dragging && styles.dropActive,
          "flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-3 py-5 text-center",
          dragging ? "border-brand/60 bg-brand/[0.04]" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50",
        )}
      >
        <FileUp className="h-5 w-5 text-slate-400" />
        <span className="w-full break-all px-1 text-[12.5px] font-semibold text-slate-700 [overflow-wrap:anywhere]">
          {file ? file.name : replacing ? "Drop the newer brand guideline here" : "Drop your brand guideline here"}
        </span>
        <span className="text-[11.5px] text-slate-500">{file ? `${(file.size / 1e6).toFixed(1)} MB` : "PDF, up to 50 MB · or click to choose"}</span>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => { choose(e.target.files?.[0]); e.target.value = "" }}
        />
      </label>

      {problem && <p role="alert" className="text-[12px] leading-snug text-red-600">{problem}</p>}

      <label className="flex items-center gap-2 text-[12px] text-slate-600">
        <input type="checkbox" checked={isLatest} onChange={(e) => setIsLatest(e.target.checked)} className="h-3.5 w-3.5 accent-[#4040c8]" />
        This is our latest brand guideline
      </label>

      {upload.isPending ? (
        <div className="space-y-1.5" role="status">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="text-[11.5px] text-slate-500">Uploading… {Math.round(progress * 100)}%</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={!file}
          className={cn(
            styles.press,
            "h-9 w-full rounded-full bg-brand text-[13px] font-semibold text-white shadow-sm hover:bg-brand/90",
            "disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none",
          )}
        >
          Upload and read it
        </button>
      )}
    </div>
  )
}

// ── The island ─────────────────────────────────────────────────────────────

interface ReadingIslandProps {
  open: boolean
  onToggle: () => void
  events: { id: number; kind: string; content: string; data: Record<string, unknown>; created_at?: string }[]
  pageCount: number | null
}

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

function ReadingIsland({ open, onToggle, events, pageCount }: ReadingIslandProps) {
  const state = islandState(events)
  const total = state.total || pageCount || 0
  const determinate = (state.stage === "reading" || state.stage === "pictures") && total > 0
  const fraction = determinate ? state.done / total : 0
  const totalElapsed = useElapsed(readStartedAt(events))
  const stageElapsed = useElapsed(state.since)
  const pagesLeft = state.stage === "reading" ? pagesSecondsLeft(events) : null
  const tallies = islandTallies(events)
  const finds = recentFinds(events)
  const busyLoop = state.stage !== "reading"

  let detail = STAGE_WORDS[state.stage]
  if (determinate && state.stage === "reading") detail += ` — ${state.done} of ${total}`
  if (determinate && state.stage === "pictures") detail += ` — ${state.done} of ${total} sheets`
  if (pagesLeft !== null) detail += ` · ${timeLeftWords(pagesLeft)} left`
  if (state.stage === "merging" && state.since) detail += ` · ${clock(stageElapsed)}`

  return (
    <div className={cn(styles.island, open && styles.islandOpen)}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={open ? "Hide what's happening" : "Show what's happening"}
        className="flex w-full items-center gap-3 rounded-[inherit] px-3.5 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
      >
        <span aria-hidden className={cn(styles.pulse, styles.islandDot, "h-2.5 w-2.5 shrink-0 rounded-full")} />
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold tracking-[-0.004em]">Reading your brand guideline</span>
          <span aria-live="polite" className="block truncate text-[11.5px] text-white/65">{islandHeadline(events)}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[11.5px] font-semibold tabular-nums text-white/85">{clock(totalElapsed)}</span>
          {total > 0 && state.stage === "reading" && (
            <span className="block text-[10.5px] tabular-nums text-white/55">{state.done}/{total}</span>
          )}
        </span>
      </button>

      {/* A slim live bar under the header, even collapsed, so it never looks frozen. */}
      {!open && (
        <div className="px-3.5 pb-3">
          <LiveBar determinate={determinate} fraction={fraction} />
        </div>
      )}

      <div className={styles.islandBody}>
        <div>
          <div className="space-y-3 px-3.5 pb-3.5">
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
          </div>
        </div>
      </div>
    </div>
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

/** A filling bar when we know how far along it is; a flowing shimmer when we don't. */
function LiveBar({ determinate, fraction }: { determinate: boolean; fraction: number }) {
  return (
    <div className={styles.progressTrack} role="progressbar" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={determinate ? Math.round(fraction * 100) : undefined}>
      {determinate ? (
        <div className={styles.progressFill} style={{ transform: `scaleX(${Math.max(fraction, 0.03)})` }} />
      ) : (
        <div className={styles.progressFlow} />
      )}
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
