"use client"

/**
 * The Brand board: everything read from the brand guideline, laid out playfully
 * in the centre where the pages were. Colours as big swatches with their codes
 * (a colour without a printed code: type it, or measure it from the page with
 * the user's OK), logos on light and dark, typefaces from the book's own
 * specimen pages, the brand's own elements, icons, and the notes. Every item
 * has a page chip that opens the real sheet. "Looks right" confirms it.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { ArrowLeft, Check, Pipette, X } from "lucide-react"
import { useState, type CSSProperties, type ReactNode } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { useBrandActions, useBrandBoard } from "@/hooks/useDesignKit"
import type { BrandBoard as Board, BrandColour } from "@/lib/api/customDesign"
import { inkOn, normaliseHex } from "@/lib/designKit"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"

interface BrandBoardProps {
  cycleId: string
  onBack: () => void
}

/**
 * The board.
 *
 * @param props see BrandBoardProps
 */
export function BrandBoard({ cycleId, onBack }: BrandBoardProps) {
  const board = useBrandBoard(cycleId, true)
  const [sheet, setSheet] = useState<number | null>(null)

  return (
    <div className={cn(styles.centreIn, "absolute inset-0 overflow-auto overscroll-contain px-8 pb-20 pt-[84px]")}>
      <div className="mx-auto w-full max-w-[980px]">
        <button
          type="button"
          onClick={onBack}
          className={cn(styles.press, "mb-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900")}
        >
          <ArrowLeft className="h-4 w-4" /> Back to the pages
        </button>
        {board.isLoading && <p className="text-[13px] text-slate-500">Laying out your brand…</p>}
        {board.isError && (
          <p role="alert" className="text-[13px] text-red-600">
            {readError(board.error as MutationError, "The brand board couldn't be loaded. Try again.")}
          </p>
        )}
        {board.data && <BoardContent cycleId={cycleId} board={board.data} onSheet={setSheet} />}
      </div>
      {sheet !== null && board.data && (
        <SheetViewer board={board.data} sheet={sheet} onClose={() => setSheet(null)} />
      )}
    </div>
  )
}

function BoardContent({ cycleId, board, onSheet }: { cycleId: string; board: Board; onSheet: (n: number) => void }) {
  const c = board.content
  const url = (path?: string | null) => (path ? board.urls[path] : undefined)
  const { confirm } = useBrandActions(cycleId)
  const [typed, setTyped] = useState<Record<string, string>>({})
  let i = 0
  const next = () => ({ ["--i" as string]: i++ }) as CSSProperties

  const chips = (sheets?: number[]) => (
    <span className="flex flex-wrap items-center gap-1">
      {(sheets ?? []).slice(0, 3).map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onSheet(n)}
          className={cn(styles.press, "rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-900/[0.1]")}
        >
          {c.sheets?.[String(n)]?.label ?? `sheet ${n}`}
        </button>
      ))}
      {(sheets?.length ?? 0) > 3 && (
        <span className="px-1 text-[11px] text-slate-400">+{(sheets?.length ?? 0) - 3} more</span>
      )}
    </span>
  )

  return (
    <div className="space-y-12">
      <header className={styles.rise} style={next()}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">Brand board</p>
        <h1 className="mt-2 text-[40px] font-semibold leading-[1.05] tracking-[-0.028em] text-slate-900">
          {c.brand_name || "Your brand"}
        </h1>
        {c.summary && <p className="mt-3 max-w-[62ch] text-[15px] leading-[1.6] text-slate-600">{c.summary}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => confirm.mutate(typed)}
            disabled={confirm.isPending || board.confirmed}
            className={cn(styles.press, "inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-brand/90 disabled:bg-emerald-500")}
          >
            <Check className="h-4 w-4" /> {board.confirmed ? "Confirmed" : "Looks right"}
          </button>
          <span className="text-[12px] text-slate-500">From {board.file_name}</span>
          {confirm.isError && <span role="alert" className="text-[12px] text-red-600">{readError(confirm.error as MutationError, "Couldn't save. Try again.")}</span>}
        </div>
      </header>

      {c.colours?.length > 0 && (
        <Section title="Colours" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4">
            {c.colours.map((colour, k) => (
              <ColourCard key={colour.key} cycleId={cycleId} colour={colour} index={k}
                typed={typed[colour.key] ?? ""} onType={(v) => setTyped((t) => ({ ...t, [colour.key]: v }))}
                chips={chips(colour.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.logos?.length > 0 && (
        <Section title="Logo" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {c.logos.map((logo, k) => (
              <ItemCard key={k} picture={url(logo.asset)} title={logo.name || "Logo"}
                summary={logo.use} chips={chips(logo.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.typefaces?.length > 0 && (
        <Section title="Typography" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
            {c.typefaces.map((face, k) => (
              <ItemCard key={k} picture={url(face.asset)} title={face.family || "Typeface"}
                summary={[face.role, (face.weights ?? []).join(" · ")].filter(Boolean).join(" — ")}
                details={[face.notes]} chips={chips(face.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.devices?.length > 0 && (
        <Section title="The brand's own elements" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
            {c.devices.map((d, k) => (
              <ItemCard key={k} picture={url(d.asset)} title={d.name || "Brand element"}
                summary={d.what}
                details={[d.recipe ? `How it's made: ${d.recipe}` : undefined, d.use]} chips={chips(d.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.icons?.present && (
        <Section title="Icons" style={next()}>
          <p className="mb-3 text-[13px] text-slate-600">
            {c.icons.count ? `${c.icons.count} icons` : "An icon set"}{c.icons.style ? ` — ${c.icons.style}` : ""}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {(c.icons.assets ?? []).map((path) => (
              <Picture key={path} src={url(path)} alt="Icon set" className="rounded-2xl bg-white" tall />
            ))}
          </div>
          <div className="mt-2">{chips(c.icons.sheets)}</div>
        </Section>
      )}

      <Notes title="Photography" items={c.photography} style={next()} />
      <Notes title="Layout and grid" items={c.layout} style={next()} />
      <Notes title="Charts and tables" items={c.charts_tables} style={next()} />
      {c.tone?.length > 0 && (
        <Section title="Tone" style={next()}>
          <div className="flex flex-wrap gap-2">
            {c.tone.map((word) => (
              <span key={word} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgb(15_23_42/0.06)]">{word}</span>
            ))}
          </div>
        </Section>
      )}
      <Notes title="Other rules" items={c.rules} style={next()} />
      {c.unsure?.length > 0 && (
        <Section title="We weren't sure about" style={next()}>
          <ul className="space-y-2">
            {c.unsure.map((u, k) => (
              <li key={k} className="rounded-2xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                <span className="font-semibold">{u.item}:</span> {u.question} <span className="ms-1">{chips(u.sheets)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function Section({ title, style, children }: { title: string; style: CSSProperties; children: ReactNode }) {
  return (
    <section className={styles.rise} style={style}>
      <h2 className="mb-4 text-[20px] font-semibold tracking-[-0.016em] text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

function Notes({ title, items, style }: { title: string; items?: string[]; style: CSSProperties }) {
  if (!items?.length) return null
  return (
    <Section title={title} style={style}>
      <ul className="max-w-[70ch] space-y-1.5 text-[13.5px] leading-[1.55] text-slate-600">
        {items.map((item, k) => <li key={k}>— {item}</li>)}
      </ul>
    </Section>
  )
}

/**
 * A cut-out picture held inside its box: the picture is pinned to the box and
 * scaled to fit, so a large crop can never spill over the text below it.
 */
function Picture({ src, alt, className, tall }: { src?: string; alt?: string; className?: string; tall?: boolean }) {
  return (
    <div className={cn("relative overflow-hidden", tall ? "h-56" : "h-40", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed storage links, sized by the box
        <img src={src} alt={alt ?? ""} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-4" />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-[11px] text-slate-400">No picture found</span>
      )}
    </div>
  )
}

/** One board card: picture, name, a two-line summary, and the long notes behind "Details". */
function ItemCard({ picture, title, summary, details = [], chips }: {
  picture?: string; title: string; summary?: string; details?: (string | undefined)[]; chips: ReactNode
}) {
  const more = details.filter((line): line is string => Boolean(line && line.trim()))
  return (
    <figure className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(15_23_42/0.06)]">
      <Picture src={picture} alt={title} className="shrink-0 bg-slate-50" />
      <figcaption className="flex flex-1 flex-col gap-1.5 p-3.5">
        <p className="text-[14px] font-semibold tracking-[-0.006em] text-slate-900">{title}</p>
        {summary && <p title={summary} className="line-clamp-2 text-[12.5px] leading-snug text-slate-500">{summary}</p>}
        {more.length > 0 && (
          <details className="group text-[12px] leading-snug text-slate-500">
            <summary className="cursor-pointer list-none text-[12px] font-semibold text-brand hover:underline [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Details</span>
              <span className="hidden group-open:inline">Hide details</span>
            </summary>
            <div className="mt-1.5 space-y-1.5">
              {more.map((line, k) => <p key={k}>{line}</p>)}
            </div>
          </details>
        )}
        <div className="mt-auto pt-1">{chips}</div>
      </figcaption>
    </figure>
  )
}

function ColourCard({ cycleId, colour, index, typed, onType, chips }: {
  cycleId: string; colour: BrandColour; index: number; typed: string; onType: (v: string) => void; chips: ReactNode
}) {
  const { measure } = useBrandActions(cycleId)
  const hex = normaliseHex(colour.hex || "") ?? normaliseHex(typed)
  const typedOk = !typed || Boolean(normaliseHex(typed))
  return (
    <div className={cn(styles.swatch, "overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(15_23_42/0.06)]")}
      style={{ ["--i" as string]: index } as CSSProperties}>
      <div className="flex h-28 items-end p-3" style={{ background: hex ?? "repeating-linear-gradient(135deg,#f1f2f5 0 6px,#e7e9ee 6px 12px)", color: inkOn(hex ?? undefined) }}>
        <span className="text-[12px] font-semibold tabular-nums">{hex ?? "No code"}</span>
      </div>
      <div className="space-y-1 p-3">
        <p className="text-[13px] font-semibold text-slate-900">{colour.name}</p>
        {colour.role && <p title={colour.role} className="line-clamp-2 text-[11.5px] leading-snug text-slate-500">{colour.role}</p>}
        {[colour.cmyk && `CMYK ${colour.cmyk}`, colour.pantone && `Pantone ${colour.pantone}`, colour.rgb && `RGB ${colour.rgb}`]
          .filter(Boolean).map((line) => <p key={line as string} className="text-[11px] tabular-nums text-slate-500">{line}</p>)}
        {colour.needs_code && (
          <div className="space-y-1.5 pt-1">
            <label className="block text-[11px] font-medium text-slate-600" htmlFor={`hex-${colour.key}`}>
              The book has no code for this colour. Type it:
            </label>
            <input
              id={`hex-${colour.key}`}
              value={typed}
              onChange={(e) => onType(e.target.value)}
              placeholder="#00A3E0"
              className={cn("h-8 w-full rounded-lg border px-2 text-[12px] tabular-nums", typedOk ? "border-slate-200" : "border-red-300")}
            />
            {!typedOk && <p className="text-[11px] text-red-600">Use a 6-digit code like #00A3E0.</p>}
            {colour.swatch && (
              <button
                type="button"
                onClick={() => measure.mutate(colour.key)}
                disabled={measure.isPending}
                className={cn(styles.press, "inline-flex items-center gap-1 text-[11.5px] font-semibold text-brand hover:underline")}
              >
                <Pipette className="h-3.5 w-3.5" /> {measure.isPending ? "Measuring…" : "Or measure it from the page"}
              </button>
            )}
            {measure.isError && <p role="alert" className="text-[11px] text-red-600">{readError(measure.error as MutationError, "Couldn't measure it. Type the code instead.")}</p>}
          </div>
        )}
        {chips}
      </div>
    </div>
  )
}

function SheetViewer({ board, sheet, onClose }: { board: Board; sheet: number; onClose: () => void }) {
  const info = board.content.sheets?.[String(sheet)]
  const src = info?.image ? board.urls[info.image] : undefined
  return (
    <div role="dialog" aria-modal="true" aria-label={info?.label ?? `Sheet ${sheet}`}
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 p-8" onClick={onClose}
      onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className={cn(styles.centreIn, "relative max-h-full max-w-full")} onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" autoFocus
          className={cn(styles.press, "absolute -end-3 -top-3 grid h-9 w-9 place-items-center rounded-full bg-white text-slate-700 shadow")}>
          <X className="h-4 w-4" />
        </button>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
          <img src={src} alt={info?.label ?? ""} className="max-h-[85vh] max-w-[90vw] rounded-lg shadow-2xl" />
        ) : (
          <p className="rounded-xl bg-white p-6 text-[13px] text-slate-600">This page&apos;s picture isn&apos;t available.</p>
        )}
        <p className="mt-2 text-center text-[12px] font-medium text-white">{info?.label}</p>
      </div>
    </div>
  )
}
