"use client"

/**
 * The Brand board: everything read from the brand guideline, laid out playfully
 * in the centre where the pages were. Colours as big swatches (the book's hex,
 * else its RGB, else its CMYK); clicking any swatch opens the colour picker,
 * which saves at once. Logos as the book has them (never inverted), grouped by
 * what they are to the company with the main logo first, typefaces
 * from the book's own specimen pages, the brand's own elements, icons, and the
 * notes. Every item has a page chip that opens the real sheet. "Looks right"
 * confirms it.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { Check, ChevronDown, Pipette, X } from "lucide-react"
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { useBrandActions, useBrandBoard } from "@/hooks/useDesignKit"
import type { BrandBoard as Board, BrandColour, BrandLogo } from "@/lib/api/customDesign"
import { isEmptyColour, shownColour } from "@/lib/colour"
import { groupLogos, inkOn } from "@/lib/designKit"
import { cn } from "@/lib/utils"

import { ColourPicker, type PickerPage } from "./ColourPicker"
import styles from "./custom-design.module.css"

/** The board's parts, in order, with the names in its row of links. */
const BOARD_SECTIONS = [
  { key: "colours", name: "Colours" },
  { key: "logo", name: "Logo" },
  { key: "typography", name: "Typography" },
  { key: "elements", name: "Shapes" },
  { key: "icons", name: "Icons" },
  { key: "photography", name: "Photography" },
  { key: "layout", name: "Layout" },
  { key: "charts", name: "Charts" },
  { key: "tone", name: "Tone" },
  { key: "rules", name: "Rules" },
  { key: "questions", name: "Questions" },
] as const

export type BoardSection = (typeof BOARD_SECTIONS)[number]["key"]

/** Where on the board to go. A new object for every click, so asking for the same place twice still goes there. */
export interface BoardTarget {
  /** The part to go to; the top when missing. */
  section?: BoardSection
  /** One card in that part, by its place in the guideline's list. */
  item?: number
}

/** Opens the board, at a part or at one card in it. */
export type OpenBoard = (section?: BoardSection, item?: number) => void

interface BrandBoardProps {
  cycleId: string
  target: BoardTarget
}

/**
 * The board.
 *
 * @param props see BrandBoardProps
 */
export function BrandBoard({ cycleId, target }: BrandBoardProps) {
  const board = useBrandBoard(cycleId, true)
  const [sheet, setSheet] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  const ready = Boolean(board.data)

  const arrived = useRef(false)

  // Focus comes along, so the keyboard scrolls the board; then go to the place asked for.
  useLayoutEffect(() => {
    const box = scroller.current
    box?.focus({ preventScroll: true })
    if (!ready || !box) return
    // Opening lands there at once; a board already on screen glides, so the user sees where it went.
    goTo(box, target, arrived.current)
    arrived.current = true
  }, [ready, target])

  return (
    <div ref={scroller} tabIndex={-1} aria-label="Brand board"
      className="absolute inset-0 overflow-auto overscroll-contain bg-[#e8eaef] px-5 pb-24 pt-[84px] outline-none sm:px-8">
      <div className="mx-auto w-full max-w-[980px]">
        {ready && <SectionLinks scroller={scroller} />}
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

/** Whether the user asked the system for less motion. */
function prefersCalm(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** Scroll the board to a part, or to one card in it (which glows for a moment, so it is easy to spot). */
function goTo(box: HTMLElement, target: BoardTarget, glide: boolean): void {
  const behavior = glide && !prefersCalm() ? "smooth" : "auto"
  const card = target.item === undefined ? null
    : box.querySelector<HTMLElement>(`[data-board="${target.section}"] [data-item="${target.item}"]`)
  if (card) {
    card.scrollIntoView({ block: "center", behavior })
    const ring = "0 0 0 3px #4040c8, 0 0 0 10px rgb(64 64 200 / 0.22)"
    card.animate({ boxShadow: [ring, ring, "0 0 0 3px rgb(64 64 200 / 0), 0 0 0 10px rgb(64 64 200 / 0)"], offset: [0, 0.65, 1] },
      { duration: 2400, easing: "ease-out" })
    return
  }
  const part = target.section && box.querySelector(`[data-board="${target.section}"]`)
  if (part) part.scrollIntoView({ block: "start", behavior })
  else box.scrollTo({ top: 0, behavior })
}

/** The floating row of links to the board's parts; the one in view is marked. */
function SectionLinks({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const [present, setPresent] = useState<BoardSection[]>([])
  const [current, setCurrent] = useState<BoardSection | null>(null)
  const row = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const parts = Array.from(box.querySelectorAll<HTMLElement>("[data-board]"))
    /** The last part whose top has passed under the links; the final one once the end is reached. */
    const look = () => {
      const line = box.getBoundingClientRect().top + 170
      const passed = parts.filter((part) => part.getBoundingClientRect().top <= line)
      const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 4
      const part = atEnd ? parts[parts.length - 1] : passed[passed.length - 1]
      setCurrent((part?.dataset.board as BoardSection | undefined) ?? null)
      setPresent((known) => (known.length === parts.length ? known : parts.map((item) => item.dataset.board as BoardSection)))
    }
    const frame = requestAnimationFrame(look)
    box.addEventListener("scroll", look, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      box.removeEventListener("scroll", look)
    }
  }, [scroller])

  // Keep the marked link in sight when the row itself is scrolled sideways.
  useEffect(() => {
    const link = row.current?.querySelector<HTMLElement>("[aria-current]")
    if (link && row.current) row.current.scrollTo({ left: link.offsetLeft - row.current.clientWidth / 2 + link.clientWidth / 2, behavior: "smooth" })
  }, [current])

  const go = (key: BoardSection) => {
    if (scroller.current) goTo(scroller.current, { section: key }, true)
  }

  return (
    <nav aria-label="Parts of the Brand board" className={cn(styles.links, "sticky top-0 z-20 -mt-1 mb-9 w-fit max-w-full rounded-full")}>
      <div ref={row} className={cn(styles.strip, "relative flex gap-0.5 overflow-x-auto rounded-full p-1")}>
        {BOARD_SECTIONS.filter((section) => present.includes(section.key)).map((section) => (
          <button key={section.key} type="button" onClick={() => go(section.key)} aria-current={current === section.key ? "true" : undefined}
            className={cn(styles.press, "shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50",
              current === section.key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-900/[0.06] hover:text-slate-900")}>
            {section.name}
          </button>
        ))}
      </div>
    </nav>
  )
}

function BoardContent({ cycleId, board, onSheet }: { cycleId: string; board: Board; onSheet: (n: number) => void }) {
  const c = board.content
  const url = (path?: string | null) => (path ? board.urls[path] : undefined)
  const { confirm, setColour } = useBrandActions(cycleId)
  const [picking, setPicking] = useState<BrandColour | null>(null)
  const colours = (c.colours ?? []).filter((colour) => !isEmptyColour(colour))

  /** The pages a colour appears on, its swatch page first, for "Pick from the page". */
  const pagesFor = (colour: BrandColour): PickerPage[] => {
    const sheets = [colour.swatch?.sheet, ...(colour.sheets ?? [])].filter((n): n is number => typeof n === "number")
    return Array.from(new Set(sheets)).map((n) => {
      const info = c.sheets?.[String(n)]
      return { sheet: n, label: info?.label ?? `sheet ${n}`, src: info?.image ? board.urls[info.image] : undefined }
    })
  }

  function openPicker(colour: BrandColour) {
    setColour.reset()
    setPicking(colour)
  }
  let i = 0
  const next = () => ({ ["--i" as string]: i++ }) as CSSProperties

  const pageChip = (n: number) => (
    <button
      key={n}
      type="button"
      onClick={() => onSheet(n)}
      className={cn(styles.press, "rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-900/[0.1]")}
    >
      {c.sheets?.[String(n)]?.label ?? `sheet ${n}`}
    </button>
  )

  const chips = (sheets?: number[]) => (
    <span className="flex flex-wrap items-center gap-1">
      {(sheets ?? []).slice(0, 3).map(pageChip)}
      {(sheets?.length ?? 0) > 3 && (
        <span className="px-1 text-[11px] text-slate-400">+{(sheets?.length ?? 0) - 3} more</span>
      )}
    </span>
  )

  const logoCard = (logo: BrandLogo, k: number) => (
    <ItemCard key={k} picture={url(logo.asset)} title={logo.name?.trim() || "No name in the book"}
      summary={logo.use} chips={chips(logo.sheets)} />
  )
  const logoGroups = groupLogos(c.logos)
  const skipped = c.skipped ?? []

  return (
    <div className="space-y-12">
      <header className={styles.rise} style={next()}>
        <h2 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.028em] text-slate-900">
          {c.brand_name || "Your brand"}
        </h2>
        {c.summary && <p className="mt-3 max-w-[62ch] text-[15px] leading-[1.6] text-slate-600">{c.summary}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => confirm.mutate({})}
            disabled={confirm.isPending || board.confirmed}
            className={cn(styles.press, "inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-brand/90 disabled:bg-emerald-500")}
          >
            <Check className="h-4 w-4" /> {board.confirmed ? "Confirmed" : "Looks right"}
          </button>
          <span className="text-[12px] text-slate-500">From {board.file_name}</span>
          {confirm.isError && <span role="alert" className="text-[12px] text-red-600">{readError(confirm.error as MutationError, "Couldn't save. Try again.")}</span>}
        </div>
        {skipped.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-600">
            We couldn&apos;t read {skipped.length === 1 ? "1 page" : `${skipped.length} pages`}, so anything only shown there is missing:
            {skipped.map(pageChip)}
          </p>
        )}
      </header>

      {colours.length > 0 && (
        <Section at="colours" title="Colours" style={next()}>
          <p className="-mt-2 mb-4 text-[13px] text-slate-500">Click any colour to change it or to set one the book has no code for.</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4">
            {colours.map((colour, k) => (
              <ColourCard key={colour.key} colour={colour} index={k} chips={chips(colour.sheets)}
                onPick={() => openPicker(colour)} />
            ))}
          </div>
        </Section>
      )}
      {picking && (
        <ColourPicker
          name={picking.name}
          startHex={shownColour(picking)?.hex ?? null}
          pages={pagesFor(picking)}
          saving={setColour.isPending}
          error={setColour.isError ? readError(setColour.error as MutationError, "Couldn't save the colour. Try again.") : null}
          onSave={(hex) => setColour.mutate({ key: picking.key, hex }, { onSuccess: () => setPicking(null) })}
          onClose={() => setPicking(null)}
        />
      )}

      {c.logos?.length > 0 && (
        <Section at="logo" title="Logo" style={next()}>
          {logoGroups.length === 0 ? (
            // A book read before logos were flagged: one plain list.
            <div className={LOGO_GRID}>{c.logos.map(logoCard)}</div>
          ) : (
            <div className="space-y-3">
              {logoGroups.map((group, k) => (
                <LogoGroup key={group.key} title={group.title} hint={group.hint} count={group.logos.length} startOpen={k === 0}>
                  {group.logos.map(logoCard)}
                </LogoGroup>
              ))}
            </div>
          )}
        </Section>
      )}

      {c.typefaces?.length > 0 && (
        <Section at="typography" title="Typography" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
            {c.typefaces.map((face, k) => (
              <ItemCard key={k} item={k} picture={url(face.asset)} title={face.family || "Typeface"}
                summary={[face.role, (face.weights ?? []).join(" · ")].filter(Boolean).join(" — ")}
                details={[face.notes]} chips={chips(face.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.devices?.length > 0 && (
        <Section at="elements" title="The brand's own elements" style={next()}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
            {c.devices.map((d, k) => (
              <ItemCard key={k} item={k} picture={url(d.asset)} title={d.name || "Brand element"}
                summary={d.what}
                details={[d.recipe ? `How it's made: ${d.recipe}` : undefined, d.use]} chips={chips(d.sheets)} />
            ))}
          </div>
        </Section>
      )}

      {c.icons?.present && (
        <Section at="icons" title="Icons" style={next()}>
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

      <Notes at="photography" title="Photography" items={c.photography} style={next()} />
      <Notes at="layout" title="Layout and grid" items={c.layout} style={next()} />
      <Notes at="charts" title="Charts and tables" items={c.charts_tables} style={next()} />
      {c.tone?.length > 0 && (
        <Section at="tone" title="Tone" style={next()}>
          <div className="flex flex-wrap gap-2">
            {c.tone.map((word) => (
              <span key={word} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgb(15_23_42/0.06)]">{word}</span>
            ))}
          </div>
        </Section>
      )}
      <Notes at="rules" title="Other rules" items={c.rules} style={next()} />
      {!(c.unsure?.length > 0) && (
        <Section at="questions" title="Questions for you" style={next()}>
          <p className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-[13.5px] text-slate-600 shadow-[0_1px_2px_rgb(15_23_42/0.06)]">
            <Check className="h-4 w-4 text-emerald-600" /> None — the book answers everything your design team needs.
          </p>
        </Section>
      )}
      {c.unsure?.length > 0 && (
        <Section at="questions" title="Questions for you" style={next()}>
          <p className="-mt-2 mb-4 text-[13px] text-slate-500">The book doesn&apos;t settle these. Your design team will need your answer.</p>
          <ul className="space-y-2.5">
            {c.unsure.map((u, k) => (
              <li key={k} className="flex flex-col gap-2 rounded-2xl bg-white px-4 py-3.5 shadow-[0_1px_2px_rgb(15_23_42/0.06)]">
                <p className="text-[13.5px] leading-snug text-slate-800">
                  <span className="font-semibold text-slate-900">{u.item}: </span>{u.question}
                </p>
                {chips(u.sheets)}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

const LOGO_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-4"

/** One group of logos under a header that opens and closes it. */
function LogoGroup({ title, hint, count, startOpen, children }: {
  title: string; hint: string; count: number; startOpen: boolean; children: ReactNode
}) {
  const [open, setOpen] = useState(startOpen)
  const bodyId = useId()
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(styles.press, "flex w-full items-center gap-3 rounded-2xl bg-white/70 px-4 py-3 text-start hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold tracking-[-0.006em] text-slate-900">
            {title} <span className="ms-1 font-medium tabular-nums text-slate-400">{count}</span>
          </span>
          <span className="block text-[12px] leading-snug text-slate-500">{hint}</span>
        </span>
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={bodyId} inert={!open} className={cn(styles.fold, open && styles.foldOpen)}>
        <div>
          {/* Padding keeps the cards' soft shadows inside the clipped area. */}
          <div className={cn(LOGO_GRID, "px-0.5 pb-3 pt-3")}>{children}</div>
        </div>
      </div>
    </div>
  )
}

function Section({ at, title, style, children }: { at: BoardSection; title: string; style: CSSProperties; children: ReactNode }) {
  return (
    <section data-board={at} className={cn(styles.rise, "scroll-mt-[136px]")} style={style}>
      <h3 className="mb-4 text-[20px] font-semibold tracking-[-0.016em] text-slate-900">{title}</h3>
      {children}
    </section>
  )
}

function Notes({ at, title, items, style }: { at: BoardSection; title: string; items?: string[]; style: CSSProperties }) {
  if (!items?.length) return null
  return (
    <Section at={at} title={title} style={style}>
      <ul className="max-w-[70ch] space-y-1.5 text-[13.5px] leading-[1.55] text-slate-600">
        {items.map((item, k) => <li key={k} className="relative ps-4 before:absolute before:start-0 before:top-[0.72em] before:h-1 before:w-1 before:rounded-full before:bg-slate-400">{item}</li>)}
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
function ItemCard({ item, picture, title, summary, details = [], chips }: {
  /** Its place in the guideline's list, when the kit links straight to it. */
  item?: number; picture?: string; title: string; summary?: string; details?: (string | undefined)[]; chips: ReactNode
}) {
  const more = details.filter((line): line is string => Boolean(line && line.trim()))
  return (
    <figure data-item={item} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(15_23_42/0.06)]">
      <Picture src={picture} alt={title} className="shrink-0 bg-slate-50" />
      <figcaption className="flex flex-1 flex-col gap-1.5 p-3.5">
        <p className="text-[14px] font-semibold tracking-[-0.006em] text-slate-900 [overflow-wrap:anywhere]">{title}</p>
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

/** Where the card's colour came from, in a few words; null when it is the book's own hex. */
function colourNote(colour: BrandColour, from: "hex" | "rgb" | "cmyk" | undefined): string | null {
  if (colour.source === "picked by the user") return "Picked by you"
  if (from === "rgb") return "From the book's RGB code"
  if (from === "cmyk") return "Close match from the CMYK code"
  return null
}

/**
 * One brand colour. The whole swatch is a button that opens the picker; a
 * colour with no code says so and invites the user to set it.
 */
function ColourCard({ colour, index, chips, onPick }: {
  colour: BrandColour; index: number; chips: ReactNode; onPick: () => void
}) {
  const shown = shownColour(colour)
  const note = colourNote(colour, shown?.from)
  const name = colour.name?.trim() || "Unnamed colour"
  return (
    <div className={cn(styles.swatch, "flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(15_23_42/0.06)]")}
      style={{ ["--i" as string]: index } as CSSProperties}>
      <button
        type="button"
        onClick={onPick}
        aria-label={shown ? `Change the colour of ${name} (now ${shown.hex})` : `Set the colour of ${name}`}
        className="group relative h-28 w-full shrink-0 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
        style={shown
          ? { background: shown.hex, color: inkOn(shown.hex) }
          : { background: "repeating-linear-gradient(135deg,#f6f7f9 0 7px,#eceef2 7px 14px)" }}
      >
        {shown ? (
          <>
            <span key={shown.hex} className={cn(styles.countPop, "absolute bottom-3 start-3 text-[12px] font-semibold tabular-nums")}>
              {shown.hex}
            </span>
            <span className="absolute end-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-800 opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
              <Pipette className="h-3 w-3" /> Change
            </span>
          </>
        ) : (
          <span className="absolute inset-0 grid place-items-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 shadow-sm transition-colors group-hover:border-brand group-hover:text-brand">
              <Pipette className="h-3.5 w-3.5" /> Set the colour
            </span>
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-[13px] font-semibold text-slate-900">{name}</p>
        {colour.role && <p title={colour.role} className="line-clamp-2 text-[11.5px] leading-snug text-slate-500">{colour.role}</p>}
        {[colour.cmyk && `CMYK ${colour.cmyk}`, colour.pantone && `Pantone ${colour.pantone}`, colour.rgb && `RGB ${colour.rgb}`]
          .filter(Boolean).map((line) => <p key={line as string} className="text-[11px] tabular-nums text-slate-500">{line}</p>)}
        {!shown && <p className="text-[11px] text-slate-400">The book has no code for this colour.</p>}
        {note && (
          <p className={cn("inline-flex items-center gap-1 text-[11px] font-medium",
            colour.source === "picked by the user" ? "text-emerald-700" : "text-slate-400")}>
            {colour.source === "picked by the user" && <Check className="h-3 w-3" />} {note}
          </p>
        )}
        <div className="mt-auto pt-1">{chips}</div>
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
