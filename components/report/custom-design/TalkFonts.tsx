"use client"

/**
 * Choosing the report's fonts in the chat: a small page set in the report's own
 * words, and a card for every typeface we know. Pointing at a card tries it on the
 * page; a click chooses it. A typeface with no file is never imitated: the page
 * stays in a plain font and says what is needed.
 *
 * Plan: Centriton/.claude/plans/design/fonts-in-chat.md
 */

import { Check, Plus } from "lucide-react"
import { useState } from "react"

import type { DesignTalk } from "@/hooks/useDesignTalk"
import { useLiveFonts, type KitFiles } from "@/hooks/useKitMaterials"
import type { BrandBoard } from "@/lib/api/customDesign"
import { pictureUrl } from "@/lib/designKit"
import type { FontRole, OpenQuestion } from "@/lib/designTalk"
import { acceptList, bestSample, countWords, lacksLetters, type FontFamily, type ReportFacts } from "@/lib/kitMaterials"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"
import { FileActivity } from "./KitIsland"

const ROLE_WORDS: Record<FontRole, string> = { headings: "Headings", body: "Body text" }

/** A family's CSS name once its file is loaded; null when it can't be shown for real. */
function useFamilyLooks(families: FontFamily[], language: string | undefined): (family: FontFamily | undefined) => string | null {
  const samples = families.flatMap((family) => bestSample(family.files) ?? [])
  const live = useLiveFonts(samples)
  return (family) => {
    const sample = family && bestSample(family.files)
    // Without the report's letters the browser would quietly use another font.
    return sample && !lacksLetters(family.files, language) ? live[sample.id] ?? null : null
  }
}

/** Why a font can't be tried on, following its name. */
function whyNotShown(family: FontFamily | undefined, language: string | undefined): string {
  if (!family || family.files.length === 0) return "needs its file to be shown here"
  const without = lacksLetters(family.files, language)
  return without ? `has no ${without} letters` : "can't be shown in this browser"
}

interface TalkFontsProps {
  talk: DesignTalk
  topic: OpenQuestion & { role: FontRole }
  report: ReportFacts | undefined
  files: KitFiles
}

/** The small page and the typeface cards, for the role being asked about. */
export function TalkFonts({ talk, topic, report, files }: TalkFontsProps) {
  const { families, questions } = talk.fonts
  const { role } = topic
  // Tied to its role, so the next question doesn't start with the last one's font tried on.
  const [trying, setTrying] = useState<{ role: FontRole; name: string } | null>(null)
  const looks = useFamilyLooks(families, report?.language)
  const chosen = (which: FontRole) => questions.find((question) => question.role === which)?.answer?.family ?? undefined
  const shown = (which: FontRole) => (which === role && trying?.role === role ? trying.name : chosen(which))
  const familyOf = (name: string | undefined) => families.find((family) => family.name === name)

  const current = shown(role)
  const why = current === undefined || looks(familyOf(current)) ? null : whyNotShown(familyOf(current), report?.language)
  const adding = files.uploads.some((upload) => upload.kind === "font") || files.removed.some((item) => item.file.kind === "font")

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <figure className={cn(styles.stagePart, "shrink-0")}>
        <FontPage report={report} headings={looks(familyOf(shown("headings")))} body={looks(familyOf(shown("body")))} className={styles.fontPage} />
        <figcaption role="status" className="mt-2 truncate px-0.5 text-[12px] text-slate-500">
          {current === undefined ? `Point at a font to try it on your ${role === "headings" ? "headline" : "text"}`
            : why ? <><span className="font-semibold text-slate-700">{current}</span> {why}</>
              : <>{ROLE_WORDS[role]} in <span className="font-semibold text-slate-900">{current}</span></>}
        </figcaption>
      </figure>
      {adding && <div className="shrink-0 rounded-[16px] bg-[#1d1959] p-1.5 text-white"><FileActivity kind="font" files={files} /></div>}
      <ul aria-label={`Fonts for ${ROLE_WORDS[role].toLowerCase()}`}
        className={cn(styles.stagePart, styles.fontCards, "-mx-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1 pb-4 pt-1")}>
        {families.map((family) => (
          <FontCard key={family.name} family={family} board={talk.board} live={looks(family)}
            without={lacksLetters(family.files, report?.language)}
            jobs={(["headings", "body"] as const).filter((which) => chosen(which) === family.name)} picked={chosen(role) === family.name}
            onTry={(on) => setTrying(on ? { role, name: family.name } : null)}
            onChoose={() => talk.chooseFont(family.name)} onAddFiles={(added) => files.add("font", added)}
            letters={report?.language === "arabic" ? "أب" : "Aa"} />
        ))}
      </ul>
    </div>
  )
}

interface FontCardProps {
  family: FontFamily
  board: BrandBoard | undefined
  /** Its CSS name, when it can be shown for real. */
  live: string | null
  /** The alphabet it lacks for this report. */
  without: string | null
  jobs: FontRole[]
  picked: boolean
  onTry: (on: boolean) => void
  onChoose: () => void
  onAddFiles: (files: File[]) => void
  /** "Aa", or its Arabic counterpart for an Arabic report. */
  letters: string
}

/** One typeface on a line: how it looks, its name, what the guideline uses it for, and whether we have it. */
function FontCard({ family, board, live, without, jobs, picked, onTry, onChoose, onAddFiles, letters }: FontCardProps) {
  const picture = pictureUrl(board, family.asset)
  const page = family.sheet === undefined ? undefined : board?.content.sheets?.[String(family.sheet)]?.label
  const use = family.use ? `${page ? `${page}: ` : ""}${family.use}` : "Added by you"
  return (
    <li onPointerEnter={() => onTry(true)} onPointerLeave={() => onTry(false)}
      className={cn(styles.close, picked && styles.fontPicked, "relative flex items-center rounded-[16px] bg-white")}>
      <button type="button" onClick={onChoose} aria-pressed={picked} onFocus={() => onTry(true)} onBlur={() => onTry(false)}
        className={cn(styles.press, "flex min-w-0 flex-1 items-center gap-3 rounded-[16px] p-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand")}>
        <span aria-hidden className="relative grid h-[50px] w-[92px] shrink-0 place-items-center overflow-hidden rounded-[11px] bg-slate-50">
          {live ? <span className="text-[28px] leading-none text-slate-900" style={{ fontFamily: `"${live}"`, fontWeight: "normal" }}>{letters}</span>
            : picture
              // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
              ? <img src={picture} alt="" className="absolute inset-0 h-full w-full object-contain p-1.5 mix-blend-multiply" />
              : <span className="text-[22px] font-semibold text-slate-300">{letters}</span>}
          {picked && <span className="absolute start-1 top-1 grid h-[18px] w-[18px] place-items-center rounded-full bg-brand text-white"><Check className="h-2.5 w-2.5" strokeWidth={4} /></span>}
        </span>
        <span className="min-w-0 flex-1">
          <span dir="auto" title={family.name} className="block truncate text-[13.5px] font-semibold tracking-[-0.006em] text-slate-900">{family.name}</span>
          {jobs.length > 0
            ? <span className="block truncate text-[12px] font-semibold text-brand">{jobs.map((job) => ROLE_WORDS[job]).join(" and ")}</span>
            : <span title={use} className="block truncate text-[12px] text-slate-500">{use}</span>}
        </span>
      </button>
      <span className="shrink-0 pe-3 ps-2 text-[11.5px]">
        {without ? <span className="text-amber-700">No {without} letters</span>
          : family.files.length > 0 ? <span className="text-slate-500">{countWords(family.files.length, "file")}</span>
            : (
              <label title={`Add the file of ${family.name} to see it here`}
                className={cn(styles.press, "-me-1.5 inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 font-semibold text-brand hover:bg-brand/[0.07] focus-within:ring-2 focus-within:ring-brand/50")}>
                <Plus aria-hidden className="h-3 w-3" strokeWidth={2.6} /> Add file
                <input type="file" multiple accept={acceptList("font")} aria-label={`Add the font file of ${family.name}`} className="sr-only"
                  onChange={(event) => {
                    const added = Array.from(event.target.files ?? [])
                    event.target.value = ""
                    if (added.length > 0) onAddFiles(added)
                  }} />
              </label>
            )}
      </span>
    </li>
  )
}

/**
 * A small page in the report's own words. A part with no font given is set in the
 * plain font of the screen, in grey, so it is never mistaken for the real one.
 */
function FontPage({ report, headings, body, className }: { report: ReportFacts | undefined; headings: string | null; body: string | null; className?: string }) {
  const headline = report?.headline || report?.name || ""
  const look = (font: string | null) => (font ? { fontFamily: `"${font}"`, fontWeight: "normal" as const } : undefined)
  return (
    <div lang={report?.language === "arabic" ? "ar" : "en"} className={cn(styles.stagePage, "overflow-hidden rounded-[14px] bg-white px-6 py-5")}>
      <div className={cn(className, "overflow-hidden")}>
        <p dir="auto" style={look(headings)}
          className={cn("line-clamp-3 text-[25px] leading-[1.16] [overflow-wrap:anywhere]", headings ? "text-slate-900" : "font-medium tracking-[-0.02em] text-slate-400")}>
          {headline}
        </p>
        {report?.sample && (
          <p dir="auto" style={look(body)}
            className={cn("mt-3 line-clamp-5 text-[12.5px] leading-[1.6] [overflow-wrap:anywhere]", body ? "text-slate-800" : "text-slate-400")}>
            {report.sample}
          </p>
        )}
      </div>
    </div>
  )
}

/** Both chosen fonts together, under the answers. Nothing until both are chosen and at least one can be shown. */
export function FontPair({ talk, report }: { talk: DesignTalk; report: ReportFacts | undefined }) {
  const looks = useFamilyLooks(talk.fonts.families, report?.language)
  const names = talk.fonts.questions.map((question) => question.answer?.family)
  const [headings, body] = names.map((name) => looks(talk.fonts.families.find((family) => family.name === name)))
  if (names.length < 2 || names.some((name) => !name) || (!headings && !body)) return null
  return (
    <figure className={cn(styles.sent, "pb-5")}>
      <FontPage report={report} headings={headings} body={body} />
      <figcaption dir="auto" className="mt-2 px-0.5 text-[12px] text-slate-500 [overflow-wrap:anywhere]">{names.join(" with ")}</figcaption>
    </figure>
  )
}
