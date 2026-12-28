"use client"

/**
 * The Design kit rows besides the brand guideline: fonts, last year's report,
 * references, the brief and the report's content. Each shows what we already
 * have first, says where it came from, then lets the user add their own.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-islands.md
 */

import { ArrowRight, FileClock, FileText, Images, ListChecks, PenLine, Trash2, Type } from "lucide-react"

import { useBriefDraft, useLinkLastYear, useLiveFont, type KitFiles } from "@/hooks/useKitMaterials"
import type { BrandBoard, BrandItem, KitFile, KitMaterials, KitRowKey, UploadedReport } from "@/lib/api/customDesign"
import { pictureUrl } from "@/lib/designKit"
import {
  bestSample, briefLine, fontChoiceLine, fontsLine, fontsTone, fontStyleWords, lastYearLine, matchFonts, periodWords, referencesLine,
  reportLine, sizeWords, type FileKind,
} from "@/lib/kitMaterials"
import { cn } from "@/lib/utils"

import type { BoardSection, OpenBoard } from "./BrandBoard"
import styles from "./custom-design.module.css"
import { AddKitFiles, FileActivity, Here, KitCard, KitLabel, LiveBar, SmallButton, StoredFile } from "./KitIsland"

export interface KitRowProps {
  open: boolean
  onToggle: () => void
  materials: KitMaterials | undefined
  board: BrandBoard | undefined
  files: KitFiles
  onOpenBoard: OpenBoard
}

const filesOf = (materials: KitMaterials | undefined, kind: FileKind) => materials?.files.filter((file) => file.kind === kind) ?? []
const isBusy = (files: KitFiles, kind: FileKind) => files.uploads.some((upload) => upload.kind === kind && upload.state !== "failed")

// ── Fonts ──────────────────────────────────────────────────────────────────

export function FontsRow({ open, onToggle, materials, board, files, onOpenBoard, onChoose }: KitRowProps & { onChoose: (from: HTMLElement) => void }) {
  const choice = materials?.font_choice
  const chosenLine = fontChoiceLine(choice)
  const jobsOf = (name: string | undefined) => [
    name && choice?.headings?.family === name ? "Headings" : null, name && choice?.body?.family === name ? "Body" : null,
  ].filter((job) => job !== null)
  const fonts = filesOf(materials, "font")
  const typefaces = board?.content.typefaces ?? []
  const { faces, others } = matchFonts(typefaces, fonts)
  const withFiles = faces.filter((item) => item.files.length > 0).length
  const busy = isBusy(files, "font")
  const sample = bestSample(fonts)
  return (
    <KitCard icon={Type} title="Fonts" open={open} onToggle={onToggle} point="fonts" skipped={isSkipped(materials, "fonts")}
      tone={busy ? "working" : fontsTone(typefaces.length, fonts.length)}
      line={busy ? "Adding your fonts…" : chosenLine ?? fontsLine(typefaces.length, withFiles, fonts.length)}
      peek={sample && <FontSample file={sample} className="text-[19px] text-[color:var(--k-ink)]" />}
      onDropFiles={(dropped) => files.add("font", dropped)}>
      {(typefaces.some((face) => face.family) || fonts.length > 0) && (
        <div>
          <button type="button" onClick={(event) => onChoose(event.currentTarget)}
            className={cn(styles.press, "group flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-white text-[14px] font-semibold tracking-[-0.008em] text-[#1c1856] hover:bg-[#f1f0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1c1856]")}>
            {choice?.headings && choice.body ? "Change your fonts" : "Choose your fonts"}
            <ArrowRight aria-hidden className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none rtl:-scale-x-100" />
          </button>
          {chosenLine && <p dir="auto" className="mt-2 px-0.5 text-[12.5px] leading-[1.5] text-white/80 [overflow-wrap:anywhere]">{chosenLine}</p>}
        </div>
      )}
      {faces.length > 0 && (
        <div>
          <KitLabel>Named in your guideline</KitLabel>
          <ul className="space-y-1.5">
            {faces.map(({ face, files: found }, index) => (
              <Typeface key={index} face={face} found={found} jobs={jobsOf(face.family)} picture={pictureUrl(board, face.asset)}
                onOpen={() => onOpenBoard("typography", index)} onRemove={files.remove} />
            ))}
          </ul>
        </div>
      )}
      {others.length > 0 && (
        <div>
          <KitLabel>{faces.length > 0 ? "Other fonts you added" : "Your fonts"}</KitLabel>
          <ul className="space-y-1.5">
            {others.map((file) => (
              <li key={file.id} className="flex items-center gap-2.5 rounded-[14px] bg-white/[0.08] p-2">
                <span className="grid h-11 w-14 shrink-0 place-items-center rounded-[9px] bg-white"><FontSample file={file} className="text-[20px] text-slate-900" /></span>
                <FontFileName file={file} strong />
                <SmallButton icon={Trash2} label={`Remove ${file.file_name}`} onClick={() => files.remove(file)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <FileActivity kind="font" files={files} />
      <AddKitFiles kind="font" files={files} label="Add font files"
        hint={faces.length > 0 ? "A guideline shows its fonts but doesn't contain the files" : "TTF, OTF, WOFF or WOFF2 · several at once"} />
    </KitCard>
  )
}

/** One typeface the guideline names: how it looks there, or live once its files are here. */
function Typeface({ face, found, jobs, picture, onOpen, onRemove }: {
  face: BrandItem; found: KitFile[]; jobs: string[]; picture?: string; onOpen: () => void; onRemove: (file: KitFile) => void
}) {
  const sample = bestSample(found)
  const name = face.family || "Typeface"
  return (
    <li className="rounded-[14px] bg-white/[0.08] p-2">
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={onOpen} aria-label={`See ${name} on the Brand board`}
          className={cn(styles.press, "relative grid h-11 w-14 shrink-0 place-items-center overflow-hidden rounded-[9px] bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70")}>
          {sample ? <FontSample file={sample} className="text-[20px] text-slate-900" />
            : picture
              // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
              ? <img src={picture} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain p-1" />
              : <span className="text-[17px] font-semibold text-slate-300">Aa</span>}
        </button>
        <span className="min-w-0 flex-1">
          <span dir="auto" title={name} className="block truncate text-[13px] font-semibold tracking-[-0.004em]">{name}</span>
          {jobs.length > 0 ? <span className="block truncate text-[11.5px] font-semibold text-[color:var(--island-accent)]">{jobs.join(" and ")}</span>
            : face.role && <span title={face.role} className="block truncate text-[11.5px] text-white/55">{face.role}</span>}
        </span>
        {found.length > 0 ? <Here>{found.length === 1 ? "1 file" : `${found.length} files`}</Here>
          : <span className="shrink-0 text-[11.5px] text-white/55">File needed</span>}
      </div>
      {found.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1 ps-[66px]">
          {found.map((file) => (
            <li key={file.id} className="flex min-w-0 max-w-full items-center rounded-full bg-white/[0.1] ps-2.5 text-[11.5px]">
              <span title={file.file_name} className="truncate">{fontStyleWords(file.font)}</span>
              <SmallButton icon={Trash2} label={`Remove ${file.file_name}`} onClick={() => onRemove(file)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function FontFileName({ file, strong }: { file: KitFile; strong?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span dir="auto" title={file.file_name} className={cn("block truncate text-[13px]", strong && "font-semibold")}>{file.font?.family ?? file.file_name}</span>
      <span className="block truncate text-[11.5px] text-white/55">{fontStyleWords(file.font)}</span>
    </span>
  )
}

/** "Aa" set in the uploaded font itself. Dimmed until the font has loaded, so it never poses as the real one. */
function FontSample({ file, className }: { file: KitFile; className?: string }) {
  const family = useLiveFont(file)
  return (
    <span aria-hidden className={cn("leading-none transition-opacity duration-300", className, !family && "opacity-30")}
      style={family ? { fontFamily: `"${family}"`, fontWeight: "normal" } : undefined}>
      Aa
    </span>
  )
}

// ── Last year's report ─────────────────────────────────────────────────────

export function LastYearRow({ open, onToggle, materials, files, cycleId }: KitRowProps & { cycleId: string }) {
  const [report] = filesOf(materials, "last_year_report")
  const uploaded = materials?.uploaded_reports ?? []
  const choice = useLinkLastYear(cycleId)
  const busy = isBusy(files, "last_year_report") || choice.linking !== null
  return (
    <KitCard icon={FileClock} title="Last year's report" open={open} onToggle={onToggle} point="last_year_report" skipped={isSkipped(materials, "last_year_report")}
      tone={busy ? "working" : report && !report.missing ? "ready" : "missing"}
      line={busy ? "Adding it…" : lastYearLine(report, uploaded.length)}
      peek={report?.preview && <Thumb src={report.preview} />}
      onDropFiles={(dropped) => files.add("last_year_report", dropped)}>
      {report && (
        <div>
          <ul><StoredFile file={report} onRemove={() => files.remove(report)} /></ul>
          <LinkedFrom report={report} />
        </div>
      )}
      <FileActivity kind="last_year_report" files={files} />
      {uploaded.length > 0 && (
        <div>
          <KitLabel>Your uploaded reports</KitLabel>
          <ul className="space-y-1.5">
            {uploaded.map((item) => (
              <UploadedReportLine key={item.id} report={item} linking={choice.linking} onUse={() => void choice.link(item.id)} />
            ))}
          </ul>
          {choice.problem && <p role="alert" className="mt-1.5 px-1 text-[11.5px] leading-snug text-[#ffc9c9]">{choice.problem}</p>}
        </div>
      )}
      <AddKitFiles kind="last_year_report" files={files} label={report ? "Upload a different PDF" : "Add last year's report"} hint="One PDF, up to 50 MB" />
    </KitCard>
  )
}

/** Where a linked report comes from, and what is still happening to it. */
function LinkedFrom({ report }: { report: KitFile }) {
  if (report.source !== "uploaded_reports") return null
  if (report.missing) {
    return (
      <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-white/70">
        This report was removed from your uploaded reports. Pick another one below, or upload a PDF.
      </p>
    )
  }
  return (
    <div className="mt-1.5 px-1">
      <p className="text-[11.5px] leading-snug text-white/60">From your uploaded reports · {periodWords(report.period)}</p>
      {report.preparing && (
        <div className="mt-1.5" aria-live="polite">
          <p className="mb-1 text-[11.5px] text-white/70">Getting its pages ready…</p>
          <LiveBar determinate={false} fraction={0} />
        </div>
      )}
    </div>
  )
}

/** One uploaded annual report that can be used as last year's report. */
function UploadedReportLine({ report, linking, onUse }: { report: UploadedReport; linking: string | null; onUse: () => void }) {
  const facts = [periodWords(report.period), sizeWords(report.size)].filter(Boolean).join(" · ")
  return (
    <li className="flex items-center gap-2.5 rounded-[14px] bg-white/[0.06] p-2">
      <span aria-hidden className="grid h-9 w-8 shrink-0 place-items-center rounded-[6px] bg-white/90">
        <FileText className="h-4 w-4 text-slate-400" />
      </span>
      <span className="min-w-0 flex-1">
        <a href={report.url ?? undefined} target="_blank" rel="noopener noreferrer" dir="auto" title={report.file_name}
          className="block truncate rounded text-[12.5px] font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
          {report.file_name}
        </a>
        <span className="block text-[11.5px] tabular-nums text-white/55">{facts}</span>
      </span>
      {report.in_use ? <Here>In use</Here> : (
        <button type="button" onClick={onUse} disabled={linking !== null} aria-label={`Use ${report.file_name} as last year's report`}
          className={cn(styles.press, "shrink-0 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1c1856] hover:bg-[#f1f0ff] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1c1856]")}>
          {linking === report.id ? "Using it…" : "Use this"}
        </button>
      )}
    </li>
  )
}

/** A tiny page at the end of a closed row. */
function Thumb({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
  return <img src={src} alt="" className="h-9 w-7 rounded-[4px] bg-white object-cover shadow-[0_0_0_0.5px_rgb(15_23_42/0.18),0_2px_6px_-2px_rgb(15_23_42/0.35)]" />
}

// ── References ─────────────────────────────────────────────────────────────

export function ReferencesRow({ open, onToggle, materials, board, files, onOpenBoard }: KitRowProps) {
  const added = filesOf(materials, "reference")
  const brand = board?.content
  const elements = (brand?.devices ?? [])
    // Its place in the full list is what the board's card goes by.
    .map((device, place) => ({ ...device, place }))
    .filter((device) => pictureUrl(board, device.asset))
  const notes: { title: string; items: string[]; section: BoardSection }[] = [
    { title: "Photography", items: brand?.photography ?? [], section: "photography" as const },
    { title: "Layout and grid", items: brand?.layout ?? [], section: "layout" as const },
  ].filter((note) => note.items.length > 0)
  const hasGuideline = elements.length > 0 || notes.length > 0
  const busy = isBusy(files, "reference")
  return (
    <KitCard icon={Images} title="References" open={open} onToggle={onToggle} point="references" skipped={isSkipped(materials, "references")}
      tone={busy ? "working" : hasGuideline || added.length > 0 ? "ready" : "missing"}
      line={busy ? "Adding your references…" : referencesLine(hasGuideline, added.length)}
      peek={elements.length > 0 && (
        <span className="flex -space-x-2.5">
          {elements.slice(0, 3).map((element, index) => (
            <span key={index} className="grid h-8 w-8 place-items-center overflow-hidden rounded-[9px] bg-white shadow-[0_0_0_1px_rgb(15_23_42/0.1)]">
              {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
              <img src={pictureUrl(board, element.asset)} alt="" loading="lazy" className="h-full w-full object-cover" />
            </span>
          ))}
        </span>
      )}
      onDropFiles={(dropped) => files.add("reference", dropped)}>
      {elements.length > 0 && (
        <div>
          <KitLabel>Brand shapes from your guideline</KitLabel>
          <ul className={cn(styles.strip, "-mx-3 flex gap-2 overflow-x-auto px-3 pb-1")}>
            {elements.slice(0, 12).map((element, index) => (
              <li key={index} className="w-[92px] shrink-0">
                <button type="button" onClick={() => onOpenBoard("elements", element.place)} title={element.name}
                  className={cn(styles.press, "block w-full rounded-[12px] text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70")}>
                  <span className="block h-[68px] overflow-hidden rounded-[12px] bg-white p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
                    <img src={pictureUrl(board, element.asset)} alt="" loading="lazy" className="h-full w-full object-contain" />
                  </span>
                  <span className="mt-1 block truncate text-[11.5px] text-white/70">{element.name || "Brand element"}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {notes.map((note) => (
        <div key={note.title}>
          <KitLabel>{note.title} in your guideline</KitLabel>
          <p className="line-clamp-3 text-[12.5px] leading-[1.5] text-white/85">{note.items[0]}</p>
          {note.items.length > 1 && (
            <button type="button" onClick={() => onOpenBoard(note.section)}
              className={cn(styles.press, "mt-1 rounded text-[12px] font-semibold text-[color:var(--island-accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60")}>
              See all {note.items.length} notes
            </button>
          )}
        </div>
      ))}
      {added.length > 0 && (
        <div>
          <KitLabel>Added by you</KitLabel>
          <ul className="space-y-1.5">{added.map((file) => <StoredFile key={file.id} file={file} onRemove={() => files.remove(file)} />)}</ul>
        </div>
      )}
      <FileActivity kind="reference" files={files} />
      <AddKitFiles kind="reference" files={files} label="Add references" hint="Reports or pages you like · PDF, PNG, JPG, WEBP" />
    </KitCard>
  )
}

// ── Brief ──────────────────────────────────────────────────────────────────

const SAVE_WORDS = { idle: "", saving: "Saving…", saved: "Saved", retrying: "Not saved yet. Your words are safe here, trying again…" }

/** What a design brief usually covers. Neutral on purpose: it must never suggest a taste. */
const BRIEF_PARTS: { name: string; about: string }[] = [
  { name: "Purpose", about: "What the report has to achieve" },
  { name: "Audience", about: "Who will read it" },
  { name: "Message", about: "What they should remember" },
  { name: "Look and feel", about: "How it should come across" },
  { name: "Limits", about: "What must be in, and what to avoid" },
]

/** What a design brief is, for someone who has never written one. */
function AboutBrief() {
  return (
    <div className="px-0.5">
      <p className="text-[14px] font-medium leading-[1.45] tracking-[-0.008em] text-white [text-wrap:pretty]">
        The page every designer starts from: what this report is for, and what great looks like to you.
      </p>
      <dl className="mt-2.5 divide-y divide-white/10 border-y border-white/10">
        {BRIEF_PARTS.map((part) => (
          <div key={part.name} className="flex items-baseline gap-3 py-[5px] text-[12.5px] leading-[1.4]">
            <dt className="w-[92px] shrink-0 font-semibold tracking-[-0.004em] text-white">{part.name}</dt>
            <dd className="min-w-0 text-white/70">{part.about}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function BriefRow({ open, onToggle, materials, files, cycleId }: KitRowProps & { cycleId: string }) {
  const brief = useBriefDraft(cycleId, materials?.brief.text)
  const added = filesOf(materials, "brief")
  const busy = isBusy(files, "brief")
  const kickoff = materials?.kickoff_brief.trim()
  return (
    <KitCard icon={PenLine} title="Design brief" open={open} onToggle={onToggle} point="brief" skipped={isSkipped(materials, "brief")}
      tone={busy ? "working" : brief.text.trim() || added.length > 0 ? "ready" : "missing"}
      line={busy ? "Adding your design brief…" : briefLine(brief.text, added.length)}
      onDropFiles={(dropped) => files.add("brief", dropped)}>
      <AboutBrief />
      <div>
        <textarea
          value={brief.text}
          onChange={(event) => brief.write(event.target.value)}
          onBlur={brief.saveNow}
          disabled={!materials}
          maxLength={50000}
          rows={5}
          dir="auto"
          aria-label="Your design brief"
          placeholder="Write your design brief…"
          className={cn(styles.brief, "block w-full resize-y rounded-[14px] px-3 py-2.5 text-[13px] leading-[1.55] text-white placeholder:text-white/45 focus:outline-none")}
        />
        <p aria-live="polite" className="mt-1 min-h-[17px] px-1 text-[11.5px] text-white/55">{SAVE_WORDS[brief.state]}</p>
      </div>
      {added.length > 0 && (
        <ul className="space-y-1.5">{added.map((file) => <StoredFile key={file.id} file={file} onRemove={() => files.remove(file)} />)}</ul>
      )}
      <FileActivity kind="brief" files={files} />
      <AddKitFiles kind="brief" files={files} label="Or add it as a file" hint="PDF, DOCX or TXT, up to 20 MB" />
      {kickoff && (
        <details className="group rounded-[14px] bg-white/[0.06] px-3 py-2.5">
          <summary className="cursor-pointer list-none rounded text-[12px] font-semibold text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show the report&apos;s kickoff brief</span>
            <span className="hidden group-open:inline">Hide the report&apos;s kickoff brief</span>
          </summary>
          <p dir="auto" className="mt-2 max-h-52 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-[1.55] text-white/75">{kickoff}</p>
        </details>
      )}
    </KitCard>
  )
}

// ── Report content ─────────────────────────────────────────────────────────

export function ReportRow({ open, onToggle, materials }: KitRowProps) {
  const report = materials?.report
  return (
    <KitCard icon={ListChecks} title="Report content" open={open} onToggle={onToggle} point="report_content"
      tone={report ? "ready" : "missing"} line={reportLine(report)}>
      {report && (
        <>
          <div>
            <p dir="auto" className="text-[15px] font-semibold leading-snug tracking-[-0.012em] [overflow-wrap:anywhere]">{report.headline || report.name}</p>
            <p className="mt-1 text-[12px] text-white/60">
              {[report.headline ? report.name : null, report.fiscal_year].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Chosen title="Concept messages" items={report.messages} />
          <Chosen title="Areas of focus" items={report.areas} />
          {report.sections.length > 0 && (
            <div>
              <KitLabel>Sections</KitLabel>
              <ol className="space-y-1">
                {report.sections.map((title, index) => (
                  <li key={index} className="flex gap-2.5 text-[12.5px] leading-snug text-white/85">
                    <span className="w-4 shrink-0 text-end tabular-nums text-white/40">{index + 1}</span>
                    <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="text-[11.5px] leading-snug text-white/50">Taken from your approved report. Nothing to add here.</p>
        </>
      )}
    </KitCard>
  )
}

/** The chosen messages or areas, the primary one brightest. */
function Chosen({ title, items }: { title: string; items: { name: string; role: string }[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <KitLabel>{title}</KitLabel>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item.name} dir="auto" className={cn("rounded-[10px] px-2.5 py-1 text-[12.5px] font-medium [overflow-wrap:anywhere]",
            item.role === "primary" ? "bg-white text-[#1c1856]" : "bg-white/[0.12]")}>
            {item.name}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** True when the person skipped this row and it is still empty (an added file makes it ready instead). */
export function isSkipped(materials: KitMaterials | undefined, row: KitRowKey): boolean {
  return Boolean(materials?.skipped?.includes(row))
}
