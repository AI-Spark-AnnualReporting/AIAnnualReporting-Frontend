"use client"

/**
 * The Design kit's building blocks. One rule for the look: a closed row is quiet
 * and white; an open row, or one that is working, is the purple island. The
 * purple is a layer that fades in, and the body grows with the grid-rows trick,
 * so both can be turned round halfway.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-islands.md
 */

import { AlertCircle, Check, ChevronDown, FileText, Plus, RotateCcw, Trash2, X, type LucideIcon } from "lucide-react"
import { useId, useState, type DragEvent, type ReactNode } from "react"

import type { KitFiles } from "@/hooks/useKitMaterials"
import type { KitFile } from "@/lib/api/customDesign"
import { acceptList, sizeWords, type FileKind, type RowTone } from "@/lib/kitMaterials"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"

const CHIP_TONE: Record<RowTone, string> = {
  missing: "bg-slate-900/[0.05] text-slate-400",
  part: "bg-brand/[0.09] text-brand",
  ready: "bg-emerald-500/[0.13] text-emerald-600",
  working: "",
  failed: "bg-red-500/[0.1] text-red-600",
}

interface KitCardProps {
  icon: LucideIcon
  title: string
  line: ReactNode
  tone: RowTone
  open: boolean
  onToggle: () => void
  /** A taste of what's inside, shown at the end of the closed row. */
  peek?: ReactNode
  /** Always visible under the header while the row works (a live bar). */
  live?: ReactNode
  /** A file dropped anywhere on the row. */
  onDropFiles?: (files: File[]) => void
  /** Design Buddy's name for this row, so it can light it up (lib/kitHighlight.ts). */
  point?: string
  /** The person said they don't have this one (Buddy's Skip). */
  skipped?: boolean
  children: ReactNode
}

/** One kit row: a white line that opens into the purple island. */
export function KitCard({ icon: Icon, title, line, tone, open, onToggle, peek, live, onDropFiles, point, skipped, children }: KitCardProps) {
  const bodyId = useId()
  const drop = useDrop(onDropFiles)
  const lit = open || tone === "working"
  return (
    <section {...drop.handlers} data-highlight={point} className={cn(styles.card, lit && styles.cardLit, drop.over && styles.cardOver)}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(styles.press, "flex min-h-[60px] w-full items-center gap-3 rounded-[inherit] px-3 py-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50")}
      >
        <span aria-hidden className={cn(styles.chip, "grid h-9 w-9 shrink-0 place-items-center rounded-[12px]", lit ? styles.chipLit : CHIP_TONE[tone])}>
          <Icon className="h-[17px] w-[17px]" strokeWidth={2.1} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={cn(styles.ink, "truncate text-[13.5px] font-semibold tracking-[-0.008em]")}>{title}</span>
            {skipped && !lit && <span className="shrink-0 rounded-full bg-slate-900/[0.06] px-1.5 py-px text-[10.5px] font-semibold tracking-[0.01em] text-slate-500">Skipped</span>}
          </span>
          <span className={cn(styles.soft, "mt-px block truncate text-[12px] leading-[1.4]")}>{line}</span>
        </span>
        {peek && !open && <span className="shrink-0">{peek}</span>}
        <ChevronDown aria-hidden className={cn(styles.soft, styles.turn, "h-4 w-4 shrink-0", open && "rotate-180")} />
      </button>
      {live}
      <div id={bodyId} inert={!open} className={cn(styles.fold, open && styles.foldOpen)}>
        <div>
          <div className="space-y-3.5 px-3 pb-3 pt-1 text-white">{children}</div>
        </div>
      </div>
    </section>
  )
}

/** A small heading inside an open row. */
export function KitLabel({ children }: { children: ReactNode }) {
  return <h4 className="mb-1.5 text-[11.5px] font-semibold tracking-[0.004em] text-white/60">{children}</h4>
}

/** Dropping files on something: whether a drag is over it, and the handlers to spread on it. */
function useDrop(onFiles?: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  if (!onFiles) return { over: false, handlers: {} }
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        setOver(true)
      },
      onDragLeave: (event: DragEvent) => {
        // Moving onto something inside still counts as being over it.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault()
        setOver(false)
        const files = Array.from(event.dataTransfer.files)
        if (files.length > 0) onFiles(files)
      },
    },
  }
}

/** The button that adds files. Dropping them anywhere on the row works too. */
export function AddFiles({ accept, multiple, label, hint, onFiles }: {
  accept: string; multiple?: boolean; label: string; hint: string; onFiles: (files: File[]) => void
}) {
  return (
    <label className={cn(styles.press, styles.addFiles, "flex cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5")}>
      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.14]"><Plus className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold tracking-[-0.004em]">{label}</span>
        <span className="block text-[11.5px] leading-snug text-white/60">{hint}</span>
      </span>
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Cleared so choosing the same file again still counts.
          event.target.value = ""
          if (files.length > 0) onFiles(files)
        }}
      />
    </label>
  )
}

/** AddFiles for one kind of kit file. */
export function AddKitFiles({ kind, files, label, hint }: { kind: FileKind; files: KitFiles; label: string; hint: string }) {
  return (
    <AddFiles accept={acceptList(kind)} multiple={kind !== "last_year_report"} label={label} hint={hint}
      onFiles={(chosen) => files.add(kind, chosen)} />
  )
}

/** Files on their way, ones that didn't make it (with why), and ones just removed (with Undo). */
export function FileActivity({ kind, files }: { kind: FileKind; files: KitFiles }) {
  const uploads = files.uploads.filter((upload) => upload.kind === kind)
  const removed = files.removed.filter((item) => item.file.kind === kind)
  if (uploads.length === 0 && removed.length === 0) return null
  return (
    <ul className="space-y-1.5" aria-live="polite">
      {uploads.map((upload) => (
        <li key={upload.id} className={cn(styles.find, "rounded-[12px] bg-white/[0.08] px-3 py-2")}>
          <div className="flex items-center gap-2">
            {upload.state === "failed" && <AlertCircle aria-hidden className="h-4 w-4 shrink-0 text-[#ffb4b4]" />}
            <span dir="auto" title={upload.file.name} className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{upload.file.name}</span>
            {upload.state === "failed" ? (
              <>
                {upload.canRetry && <SmallButton icon={RotateCcw} label={`Try ${upload.file.name} again`} onClick={() => files.retry(upload.id)} />}
                <SmallButton icon={X} label={`Dismiss ${upload.file.name}`} onClick={() => files.dismiss(upload.id)} />
              </>
            ) : (
              <span className="shrink-0 text-[11.5px] tabular-nums text-white/60">{uploadWords(upload.state, upload.progress)}</span>
            )}
          </div>
          {upload.state === "failed"
            ? <p role="alert" className="mt-0.5 text-[11.5px] leading-snug text-[#ffc9c9]">{upload.problem}</p>
            : <div className="mt-1.5"><LiveBar determinate={upload.state === "sending" && upload.progress < 1} fraction={upload.progress} /></div>}
        </li>
      ))}
      {removed.map(({ file, problem }) => (
        <li key={file.id} className={cn(styles.find, "rounded-[12px] bg-white/[0.05] px-3 py-1.5")}>
          <div className="flex items-center gap-2">
            <span dir="auto" className="min-w-0 flex-1 truncate text-[12px] text-white/60">Removed {file.file_name}</span>
            <button type="button" onClick={() => files.undoRemove(file)}
              className={cn(styles.press, "shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60")}>
              Undo
            </button>
          </div>
          {problem && <p role="alert" className="pb-1 text-[11.5px] leading-snug text-[#ffc9c9]">{problem}</p>}
        </li>
      ))}
    </ul>
  )
}

function uploadWords(state: "waiting" | "sending", progress: number): string {
  if (state === "waiting") return "Waiting"
  return progress < 1 ? `${Math.round(progress * 100)}%` : "Checking"
}

/** A round icon button on the purple. */
export function SmallButton({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={cn(styles.press, "grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60")}>
      <Icon className="h-3.5 w-3.5" />
    </button>
  )
}

/** One stored file: its picture or an icon, its name (opens it), its size, and remove. */
export function StoredFile({ file, onRemove }: { file: KitFile; onRemove: () => void }) {
  const isPicture = file.kind === "reference" && !file.page_count
  const picture = file.preview ?? (isPicture ? file.url : null)
  const facts = [file.page_count ? `${file.page_count} ${file.page_count === 1 ? "page" : "pages"}` : "", sizeWords(file.size)]
  return (
    <li className={cn(styles.find, "flex items-center gap-2.5 rounded-[14px] bg-white/[0.08] p-2")}>
      <span aria-hidden className="grid h-12 w-10 shrink-0 place-items-center overflow-hidden rounded-[7px] bg-white">
        {picture
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
          ? <img src={picture} alt="" className="h-full w-full object-cover" />
          : <FileText className="h-4 w-4 text-slate-400" />}
      </span>
      <span className="min-w-0 flex-1">
        <a href={file.url ?? undefined} target="_blank" rel="noopener noreferrer" dir="auto" title={file.file_name}
          className="block truncate rounded text-[12.5px] font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
          {file.file_name}
        </a>
        <span className="block text-[11.5px] tabular-nums text-white/55">{facts.filter(Boolean).join(" · ")}</span>
      </span>
      <SmallButton icon={Trash2} label={`Remove ${file.file_name}`} onClick={onRemove} />
    </li>
  )
}

/** A filling bar when we know how far along it is; a flowing light when we don't. */
export function LiveBar({ determinate, fraction }: { determinate: boolean; fraction: number }) {
  return (
    <div className={styles.progressTrack} role="progressbar" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={determinate ? Math.round(fraction * 100) : undefined}>
      {determinate
        ? <div className={styles.progressFill} style={{ transform: `scaleX(${Math.max(fraction, 0.03)})` }} />
        : <div className={styles.progressFlow} />}
    </div>
  )
}

/** The ring in the live pill: fills with progress, or turns while there is no number. */
export function ProgressRing({ fraction }: { fraction: number | null }) {
  const around = 2 * Math.PI * 9
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("h-6 w-6 shrink-0 -rotate-90", fraction === null && styles.ringTurning)}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="rgb(255 255 255 / 0.2)" strokeWidth="3" />
      <circle cx="12" cy="12" r="9" fill="none" stroke="#c9c6ff" strokeWidth="3" strokeLinecap="round"
        strokeDasharray={around} strokeDashoffset={around * (1 - (fraction ?? 0.28))} className={styles.ringFill} />
    </svg>
  )
}

/** A small green tick with words, for "this is here". */
export function Here({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-[#8ff0c0]">
      <Check aria-hidden className="h-3 w-3" strokeWidth={3} />{children}
    </span>
  )
}
