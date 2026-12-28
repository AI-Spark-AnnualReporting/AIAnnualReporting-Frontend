"use client"

/**
 * The Design kit, as a Dynamic Island at the top right.
 *
 * Collapsed: a pill of one icon per item, coloured by how ready it is. While
 * anything works, the pill turns into a small live island with its progress, and
 * says so for a moment when it is done. Click → it grows into the full kit, only
 * as tall as what's in it; collapse → it shrinks back along the same path.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-islands.md
 */

import { BookOpen, Check, FileClock, Images, ListChecks, Minimize2, PenLine, Type, type LucideIcon } from "lucide-react"
import { useEffect, useState } from "react"

import previewStyles from "@/components/report/create-design/preview.module.css"
import { brandRowOf, useBrandBoard, useBrandEvents, useDesignKit } from "@/hooks/useDesignKit"
import { useKitMaterials, type KitFiles, type Upload } from "@/hooks/useKitMaterials"
import type { BrandEvent, KitMaterials, KitRow, KitRowKey } from "@/lib/api/customDesign"
import { isWorking, kitDotTone } from "@/lib/designKit"
import { isKitRow, onPoint } from "@/lib/kitHighlight"
import { fontsTone, type RowTone } from "@/lib/kitMaterials"
import { cn } from "@/lib/utils"

import type { OpenBoard } from "./BrandBoard"
import { BrandGuidelineItem, readProgress } from "./BrandGuidelineItem"
import styles from "./custom-design.module.css"
import { ProgressRing } from "./KitIsland"
import { BriefRow, FontsRow, LastYearRow, ReferencesRow, ReportRow } from "./KitRows"

const ITEMS: { key: KitRowKey; name: string; icon: LucideIcon }[] = [
  { key: "brand_guideline", name: "Brand guideline", icon: BookOpen },
  { key: "fonts", name: "Fonts", icon: Type },
  { key: "last_year_report", name: "Last year's report", icon: FileClock },
  { key: "references", name: "References", icon: Images },
  { key: "brief", name: "Design brief", icon: PenLine },
  { key: "report_content", name: "Report content", icon: ListChecks },
]

const DOT: Record<RowTone, string> = {
  missing: "text-slate-400",
  part: "text-brand",
  ready: "text-emerald-600",
  working: "text-brand",
  failed: "text-red-600",
}

const TONE_WORDS: Record<RowTone, string> = {
  missing: "not added", part: "partly there", ready: "ready", working: "working", failed: "needs another try",
}

/** How long "ready" stays on the pill before it settles. A display pause, never a limit on work. */
const DONE_FOR_MS = 4000

interface DesignKitPanelProps {
  cycleId: string
  open: boolean
  onOpen: () => void
  onHide: () => void
  onOpenBoard: OpenBoard
  files: KitFiles
  /** Asks in the chat which font does which job. */
  onChooseFonts: (from: HTMLElement) => void
}

/** The kit island. */
export function DesignKitPanel({ cycleId, open, onOpen, onHide, onOpenBoard, files, onChooseFonts }: DesignKitPanelProps) {
  const kit = useDesignKit(cycleId)
  const brand = brandRowOf(kit.data)
  const events = useBrandEvents(cycleId, brand?.document_id, isWorking(brand?.state))
  const board = useBrandBoard(cycleId, brand?.state === "ready").data
  const materials = useKitMaterials(cycleId)
  const [sending, setSending] = useState<number | null>(null)
  const [openRow, setOpenRow] = useState<KitRowKey | null>(null)

  // Buddy's upload buttons (and the kit strip) open the row they mean.
  useEffect(() => onPoint(({ target, expand }) => {
    if (expand && isKitRow(target)) setOpenRow(target as KitRowKey)
  }), [])

  const job = currentJob(brand, events, sending, files.uploads)
  const done = useDoneWords(job, brand?.state === "failed" || files.uploads.some((upload) => upload.state === "failed"))
  const tones = rowTones(brand, materials.data, board !== undefined, board?.content.typefaces.length ?? 0, files.uploads, sending !== null)

  const rowProps = (key: KitRowKey) => ({
    open: openRow === key,
    onToggle: () => setOpenRow(openRow === key ? null : key),
    // A row's data belongs to the board being current; both are read once and kept.
    materials: materials.data,
    board: brand?.state === "ready" ? board : undefined,
    files,
    onOpenBoard,
  })

  return (
    <div data-highlight="kit" className={cn(previewStyles.material, styles.kit, open ? styles.kitOpen : (job || done) && styles.kitLive, "pointer-events-auto absolute end-3 top-3 z-30")}>
      {/* Collapsed: icons, or the live island. Stays mounted so the morph has both ends. */}
      <button
        type="button"
        onClick={onOpen}
        inert={open}
        aria-label={`Open the design kit. ${job ? `${job.title}, ${job.detail}. ` : ""}${ITEMS.map((item) => `${item.name}: ${TONE_WORDS[tones[item.key]]}`).join(", ")}`}
        className={cn(styles.pill, "absolute inset-x-0 top-0 h-[46px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50")}
      >
        <span className={cn(styles.face, (job || done) && styles.faceAway, "absolute inset-0 flex items-center justify-center gap-1.5")}>
          {ITEMS.map((item) => (
            <span key={item.key} title={`${item.name}: ${TONE_WORDS[tones[item.key]]}`} className="grid h-7 w-7 place-items-center">
              <item.icon aria-hidden className={cn("h-[17px] w-[17px]", DOT[tones[item.key]])} strokeWidth={tones[item.key] === "missing" ? 1.75 : 2.2} />
            </span>
          ))}
        </span>
        <span className={cn(styles.face, !(job || done) && styles.faceAway, "absolute inset-0 flex items-center gap-2.5 ps-2.5 pe-4 text-start text-white")}>
          {job ? <ProgressRing fraction={job.fraction} />
            : <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>}
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-[-0.006em]">{job?.title ?? done}</span>
          {job && <span className="shrink-0 text-[12px] tabular-nums text-white/70">{job.detail}</span>}
        </span>
      </button>
      <p className="sr-only" role="status">{done}</p>

      {/* Open: the full kit, as tall as its content. */}
      <div inert={!open} className={styles.kitGrow}>
        <div className={cn(styles.kitBody, "flex flex-col")}>
          <header className="flex shrink-0 items-center gap-2 px-4 pb-2.5 pt-3.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.016em] text-slate-900">Design kit</h2>
              <p className="mt-0.5 text-[12px] font-medium leading-tight text-slate-500">What your design team works from</p>
            </div>
            <button type="button" onClick={onHide} aria-label="Collapse the design kit" title="Collapse"
              className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
              <Minimize2 className="h-4 w-4" />
            </button>
          </header>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-2.5 pb-2.5 pt-0.5">
            {/* Only when there is nothing to show: a missed check-in never shows red. */}
            {kit.isError && !kit.data && (
              <p role="alert" className="px-2 py-1 text-[12px] text-red-600">The design kit couldn&apos;t be loaded. Check your connection; it will try again.</p>
            )}
            {!kit.data && !kit.isError && <p className="px-2 py-1 text-[12px] text-slate-500">Loading your kit…</p>}
            {brand && (
              <>
                <BrandGuidelineItem cycleId={cycleId} row={brand} open={openRow === "brand_guideline"}
                  onToggle={() => setOpenRow(openRow === "brand_guideline" ? null : "brand_guideline")}
                  events={events} board={brand.state === "ready" ? board : undefined} sending={sending} onSending={setSending} onOpenBoard={onOpenBoard} />
                <FontsRow {...rowProps("fonts")} onChoose={onChooseFonts} />
                <LastYearRow {...rowProps("last_year_report")} cycleId={cycleId} />
                <ReferencesRow {...rowProps("references")} />
                <BriefRow {...rowProps("brief")} cycleId={cycleId} />
                <ReportRow {...rowProps("report_content")} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

interface Job {
  title: string
  detail: string
  /** 0 to 1, or null when it can't be counted. */
  fraction: number | null
  /** What to say when it ends well. */
  after: string
}

/** What the pill shows while something works: the guideline first, then other files. */
function currentJob(brand: KitRow | undefined, events: BrandEvent[], sending: number | null, uploads: Upload[]): Job | null {
  const after = "Brand guideline ready"
  if (sending !== null) return { title: "Uploading guideline", detail: `${Math.round(sending * 100)}%`, fraction: sending, after: "Guideline uploaded" }
  if (isWorking(brand?.state)) {
    const { state, total, determinate, fraction } = readProgress(events, brand?.page_count ?? null)
    if (!determinate) return { title: state.stage === "merging" ? "Putting it together" : "Opening guideline", detail: "", fraction: null, after }
    return { title: state.stage === "pictures" ? "Cutting out pictures" : "Reading guideline", detail: `${state.done} of ${total}`, fraction, after }
  }
  const going = uploads.filter((upload) => upload.state !== "failed")
  if (going.length === 0) return null
  const fraction = going.reduce((sum, upload) => sum + upload.progress, 0) / going.length
  return {
    title: going.length === 1 ? "Adding 1 file" : `Adding ${going.length} files`,
    detail: fraction < 1 ? `${Math.round(fraction * 100)}%` : "Checking",
    fraction: fraction < 1 ? fraction : null, after: "Added to your kit",
  }
}

/** The good news for a few seconds after a job ends; nothing when it failed. */
function useDoneWords(job: Job | null, failed: boolean): string | null {
  const [last, setLast] = useState<string | null>(null)
  const [words, setWords] = useState<string | null>(null)
  const now = job?.after ?? null
  if (now !== last) {
    setLast(now)
    setWords(now === null && !failed ? last : null)
  }
  useEffect(() => {
    if (!words) return
    const timer = window.setTimeout(() => setWords(null), DONE_FOR_MS)
    return () => window.clearTimeout(timer)
  }, [words])
  return words
}

/** The colour of each icon in the pill (and of the chat's kit strip). */
export function rowTones(
  brand: KitRow | undefined, materials: KitMaterials | undefined, hasBoard: boolean, typefaces: number, uploads: Upload[], sending: boolean,
): Record<KitRowKey, RowTone> {
  const count = (kind: string) => materials?.files.filter((file) => file.kind === kind).length ?? 0
  const busy = (kind: string) => uploads.some((upload) => upload.kind === kind && upload.state !== "failed")
  const has = (there: boolean): RowTone => (there ? "ready" : "missing")
  return {
    brand_guideline: sending ? "working" : kitDotTone(brand?.state),
    fonts: busy("font") ? "working" : fontsTone(typefaces, count("font")),
    // A linked report that was deleted from the uploaded reports isn't there any more.
    last_year_report: busy("last_year_report") ? "working"
      : has(Boolean(materials?.files.some((file) => file.kind === "last_year_report" && !file.missing))),
    references: busy("reference") ? "working" : has(count("reference") > 0 || (brand?.state === "ready" && hasBoard)),
    brief: busy("brief") ? "working" : has(count("brief") > 0 || Boolean(materials?.brief.text.trim())),
    report_content: has(Boolean(materials)),
  }
}
