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

import { Check, ChevronDown, CornerUpLeft, Pipette, X } from "lucide-react"
import { createPortal } from "react-dom"
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { useBrandActions, useBrandBoard } from "@/hooks/useDesignKit"
import { useLiveText, type DesignTalk } from "@/hooks/useDesignTalk"
import type { BrandBoard as Board, BrandColour, BrandLogo } from "@/lib/api/customDesign"
import { isEmptyColour, shownColour } from "@/lib/colour"
import { groupLogos, inkOn, pictureUrl } from "@/lib/designKit"
import { unanswered, type OpenQuestion } from "@/lib/designTalk"
import { cn } from "@/lib/utils"

import { ColourPicker, type PickerPage } from "./ColourPicker"
import styles from "./custom-design.module.css"
import { Overlay } from "./Overlay"
import { LetterNotes } from "./TalkReply"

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
  /** Glide there because the board is already on screen; otherwise be there at once. */
  glide?: boolean
}

/** Opens the board, at a part or at one card in it. */
export type OpenBoard = (section?: BoardSection, item?: number) => void

interface BrandBoardProps {
  cycleId: string
  target: BoardTarget
  talk: DesignTalk
  /** The place in the top bar for the links to the board's parts; none while the board is away. */
  linksPlace: HTMLElement | null
}

/**
 * The board.
 *
 * @param props see BrandBoardProps
 */
export function BrandBoard({ cycleId, target, talk, linksPlace }: BrandBoardProps) {
  const board = useBrandBoard(cycleId, true)
  const [sheet, setSheet] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  const ready = Boolean(board.data)


  // Focus comes along, so the keyboard scrolls the board; then go to the place asked for.
  useLayoutEffect(() => {
    const box = scroller.current
    // Made ready ahead of time, unseen: it must not take the focus.
    if (box && !box.closest("[inert]")) box.focus({ preventScroll: true })
    if (!ready || !box) return
    goTo(box, target, Boolean(target.glide))
  }, [ready, target])

  return (
    <div ref={scroller} tabIndex={-1} aria-label="Brand board"
      className={cn(styles.boardScroll, "absolute inset-0 overflow-auto overscroll-contain bg-[#e8eaef] px-5 pb-24 outline-none sm:px-8")}>
      <div className="mx-auto w-full max-w-[980px]">
        {ready && <SectionLinks scroller={scroller} place={linksPlace} />}
        {board.isLoading && <p className="text-[13px] text-slate-500">Laying out your brand…</p>}
        {board.isError && (
          <p role="alert" className="text-[13px] text-red-600">
            {readError(board.error as MutationError, "The brand board couldn't be loaded. Try again.")}
          </p>
        )}
        {board.data && (
          <div className="space-y-12">
            <BoardContent cycleId={cycleId} board={board.data} onSheet={setSheet} />
            <Questions board={board.data} onSheet={setSheet} talk={talk} />
          </div>
        )}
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

/** The row of links to the board's parts, drawn in the top bar; the one in view is marked. */
function SectionLinks({ scroller, place }: { scroller: RefObject<HTMLDivElement | null>; place: HTMLElement | null }) {
  const [present, setPresent] = useState<BoardSection[]>([])
  const [current, setCurrent] = useState<BoardSection | null>(null)
  const row = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const parts = Array.from(box.querySelectorAll<HTMLElement>("[data-board]"))
    /** The last part whose top has passed under the top bar; the final one once the end is reached. */
    const look = () => {
      // Where a clicked part comes to rest (its scroll margin, which depends on the width), and a little more.
      const rest = parts[0] ? parseFloat(getComputedStyle(parts[0]).scrollMarginTop) : 0
      const line = box.getBoundingClientRect().top + rest + 34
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
  }, [current, place])

  const go = (key: BoardSection) => {
    if (scroller.current) goTo(scroller.current, { section: key }, true)
  }

  if (!place) return null
  return createPortal(
    <nav aria-label="Parts of the Brand board" className={cn(styles.links, styles.centreIn, "pointer-events-auto min-w-0 max-w-full rounded-full")}>
      <div ref={row} className={cn(styles.strip, styles.linksRow, "relative flex h-[46px] gap-0.5 overflow-x-auto rounded-full p-1")}>
        {BOARD_SECTIONS.filter((section) => present.includes(section.key)).map((section) => (
          <button key={section.key} type="button" onClick={() => go(section.key)} aria-current={current === section.key ? "true" : undefined}
            className={cn(styles.press, "shrink-0 rounded-full px-2 text-[12.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50",
              current === section.key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-900/[0.06] hover:text-slate-900")}>
            {section.name}
          </button>
        ))}
      </div>
    </nav>,
    place,
  )
}

interface BoardContentProps {
  cycleId: string
  board: Board
  onSheet: (n: number) => void
}

/** Whether everything but the questions is still the very same. */
function sameBoard(before: BoardContentProps, after: BoardContentProps): boolean {
  if (before.cycleId !== after.cycleId || before.onSheet !== after.onSheet) return false
  if (before.board === after.board) return true
  if (before.board.confirmed !== after.board.confirmed || before.board.urls !== after.board.urls) return false
  const [old, now] = [before.board.content, after.board.content]
  return (Object.keys(now) as (keyof typeof now)[]).every((key) => key === "unsure" || old[key] === now[key])
}

/** All the brand's parts: over a hundred cards, so they are only drawn again when one of them changes. */
const BoardContent = memo(function BoardContent({ cycleId, board, onSheet }: BoardContentProps) {
  const c = board.content
  const url = (path?: string | null) => pictureUrl(board, path)
  const { confirm, setColour } = useBrandActions(cycleId)
  const [picking, setPicking] = useState<BrandColour | null>(null)
  const colours = (c.colours ?? []).filter((colour) => !isEmptyColour(colour))

  function openPicker(colour: BrandColour) {
    setColour.reset()
    setPicking(colour)
  }
  let i = 0
  const next = () => ({ ["--i" as string]: i++ }) as CSSProperties

  const chips = (sheets?: number[]) => <PageChips board={board} sheets={sheets} onSheet={onSheet} />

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
            {skipped.map((n) => <PageChip key={n} board={board} sheet={n} onSheet={onSheet} />)}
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
          pages={colourPages(board, picking)}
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
    </div>
  )
}, sameBoard)

/** The book's name for a page; opens it. */
function PageChip({ board, sheet, onSheet }: { board: Board; sheet: number; onSheet: (n: number) => void }) {
  return (
    <button
      type="button"
      onClick={(event) => { event.stopPropagation(); onSheet(sheet) }}
      className={cn(styles.press, "rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-900/[0.1]")}
    >
      {board.content.sheets?.[String(sheet)]?.label ?? `sheet ${sheet}`}
    </button>
  )
}

/** The first three pages an item is on, and how many more. */
function PageChips({ board, sheets = [], onSheet }: { board: Board; sheets?: number[]; onSheet: (n: number) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {sheets.slice(0, 3).map((n) => <PageChip key={n} board={board} sheet={n} onSheet={onSheet} />)}
      {sheets.length > 3 && <span className="px-1 text-[11px] text-slate-500">+{sheets.length - 3} more</span>}
    </span>
  )
}

/** What the book left open, answered in the chat. */
function Questions({ board, onSheet, talk }: { board: Board; onSheet: (n: number) => void; talk: DesignTalk }) {
  const questions = board.content.unsure ?? []
  const openQuestions = unanswered(questions)
  return (
    <>
      {!(questions.length > 0) && (
        <Section at="questions" title="Questions for you" style={{}}>
          <p className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-[13.5px] text-slate-600 shadow-[0_1px_2px_rgb(15_23_42/0.06)]">
            <Check className="h-4 w-4 text-emerald-600" /> None — the book answers everything your design team needs.
          </p>
        </Section>
      )}
      {questions.length > 0 && (
        <Section at="questions" title="Questions for you" style={{}}>
          <div className="-mt-2 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-[13px] text-slate-500">
              {openQuestions.length > 0 ? talk.choosing ? "Select the one you want to answer." : "The book doesn't settle these. Answer in the chat." : "All answered. Your design team has what it needs."}
            </p>
            {openQuestions.length > 1 && (
              <button type="button" onClick={(event) => talk.answerAll(event.currentTarget)}
                className={cn(styles.press, "rounded-full bg-slate-900 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50")}>
                Answer all {openQuestions.length}
              </button>
            )}
          </div>
          <ul className="space-y-2.5">
            {questions.map((question) => (
              <QuestionCard key={question.key} question={question} talk={talk} chips={<PageChips board={board} sheets={question.sheets} onSheet={onSheet} />} />
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

/** The pages a colour appears on, its swatch page first, for "Pick from the page". */
export function colourPages(board: Board, colour: BrandColour): PickerPage[] {
  const sheets = [colour.swatch?.sheet, ...(colour.sheets ?? [])].filter((n): n is number => typeof n === "number")
  return Array.from(new Set(sheets)).map((n) => {
    const info = board.content.sheets?.[String(n)]
    return { sheet: n, label: info?.label ?? `sheet ${n}`, src: info?.image ? board.urls[info.image] : undefined }
  })
}

/** One question the book left open: ask, being answered (the words show as they're typed), or answered. */
function QuestionCard({ question, talk, chips }: { question: OpenQuestion; talk: DesignTalk; chips: ReactNode }) {
  const card = useRef<HTMLLIElement | null>(null)
  const answering = talk.topic?.key === question.key
  const { answer } = question
  const toPick = talk.choosing && !answering && !answer
  return (
    // While a question is being picked the whole card takes the click; the Answer button does the same for the keyboard.
    <li ref={card} onClick={toPick ? () => talk.answer(question, card.current) : undefined}
      className={cn(styles.question, answering && styles.questionLive, toPick && styles.questionToPick, "rounded-[18px] bg-white p-4")}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <p dir="auto" className="text-[14px] leading-[1.5] text-slate-700">
            {question.item && <span className="font-semibold text-slate-900">{question.item}. </span>}{question.question}
          </p>
          {chips}
        </div>
        {!answering && !answer && (
          <button type="button" onClick={(event) => { event.stopPropagation(); talk.answer(question, card.current) }}
            className={cn(styles.press, "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2")}>
            <CornerUpLeft aria-hidden className="h-3.5 w-3.5" /> Answer
          </button>
        )}
      </div>
      {answering && <LiveAnswer talk={talk} />}
      {!answering && answer && (
        <div className={cn(styles.answered, "mt-3 flex items-start gap-2.5 rounded-[13px] bg-emerald-50 px-3 py-2.5")}>
          <span aria-hidden className="mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
          <div className="min-w-0 flex-1">
            <p dir="auto" className="whitespace-pre-wrap text-[13.5px] leading-[1.45] text-emerald-950 [overflow-wrap:anywhere]">
              {answer.kind === "decide" ? "Left to your design team" : answer.text}
            </p>
            <LetterNotes answer={answer} className="mt-0.5 text-emerald-900/75" />
          </div>
          <button type="button" onClick={() => talk.answer(question, card.current)}
            className={cn(styles.press, "-my-0.5 shrink-0 rounded-full px-2 py-0.5 text-[12.5px] font-semibold text-emerald-800 hover:bg-emerald-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50")}>
            Change
          </button>
        </div>
      )}
    </li>
  )
}

/** The words being typed in the chat, live on the card. */
function LiveAnswer({ talk }: { talk: DesignTalk }) {
  const text = useLiveText(talk.draft)
  return (
    <p dir="auto" className="mt-3 flex min-h-[40px] items-center rounded-[13px] bg-brand/[0.06] px-3 py-2 text-[13.5px] leading-[1.45] text-slate-800">
      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {text || <span className="text-slate-500">Answering in the chat</span>}
        <span aria-hidden className={cn(styles.caret, "ms-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.18em] rounded-full bg-brand")} />
      </span>
    </p>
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
    <section data-board={at} className={cn(styles.rise, styles.boardPart)} style={style}>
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
      <Picture src={picture} alt={title} className="shrink-0 border-b border-slate-900/[0.05] bg-white" />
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

/** One page of the book, large. */
export function SheetViewer({ board, sheet, onClose }: { board: Board; sheet: number; onClose: () => void }) {
  const info = board.content.sheets?.[String(sheet)]
  const src = info?.image ? board.urls[info.image] : undefined
  return (
    <Overlay>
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
    </Overlay>
  )
}
