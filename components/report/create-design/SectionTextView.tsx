"use client"

/**
 * The section's own text, shown on the right while no template is chosen.
 *
 * Replaces the empty "Plain layout" / "No landscape template yet" cards: a PM
 * opening Create Design for the first time should see what there is to design,
 * not a blank box. Read-only: the text is edited in the Report Builder.
 *
 * Every piece of text is rendered as a React text node (never as HTML), so
 * nothing in a report can inject markup or links. `dir="auto"` lets Arabic and
 * English paragraphs each run their own way, even mixed in one section.
 */

import { FileText } from "lucide-react"

import type {
  SectionBlocks, SectionNumericBlock, SectionProfile, SectionQuoteBlock, SectionTableBlock,
} from "@/lib/api/sectionBlocks"
import type { Orientation } from "@/lib/orientation"
import { hasSectionText, sectionTextSummary } from "@/lib/sectionText"

/** The notice under the header: what printing looks like with no template. */
function plainLayoutNotice(orientation: Orientation): string {
  if (orientation === "landscape") {
    return "No landscape template yet. Until you pick one, this section prints in the plain two-column " +
      "landscape layout. Pick a landscape template on the left, or use one for all sections from there."
  }
  return "No template chosen yet. Until you pick one, this section prints in the plain layout. " +
    "Click a template on the left to see this text laid out."
}

/** A small label over each kind of content. */
function GroupLabel({ children }: { children: string }) {
  return (
    <p className="mb-2 mt-6 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-500">
      {children}
    </p>
  )
}

/** The headings and paragraphs, in the order the report has them. */
function NarrativeText({ blocks }: { blocks: SectionBlocks["narrative_blocks"] }) {
  const visible = blocks.filter((block) => block?.text?.trim())
  return (
    <>
      {visible.map((block, index) =>
        block.kind === "heading" ? (
          <h4 key={index} dir="auto" className="mt-5 text-[13.5px] font-semibold text-slate-900 first:mt-0">
            {block.text}
          </h4>
        ) : (
          <p
            key={index}
            dir="auto"
            className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-slate-700 [overflow-wrap:anywhere]"
          >
            {block.text}
          </p>
        ),
      )}
    </>
  )
}

/** One key figure: the value large, the label and the prior value under it. */
function FigureTile({ figure }: { figure: SectionNumericBlock }) {
  const prior = figure.value_prior?.trim()
  return (
    <div dir="auto" className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
      <p className="text-[15px] font-semibold text-slate-900 [overflow-wrap:anywhere]">
        {figure.value_current}
      </p>
      <p className="mt-0.5 text-[11.5px] leading-snug text-slate-600 [overflow-wrap:anywhere]">
        {figure.label}
        {figure.period_current ? ` (${figure.period_current})` : ""}
      </p>
      {prior && (
        <p className="mt-0.5 text-[11px] text-slate-400">
          {figure.period_prior ? `${figure.period_prior}: ` : "Before: "}
          {prior}
        </p>
      )}
    </div>
  )
}

/** A pull quote with who said it. */
function QuoteBlock({ quote }: { quote: SectionQuoteBlock }) {
  return (
    <blockquote dir="auto" className="mt-2 border-s-2 border-indigo-300 ps-3">
      <p className="text-[13px] italic leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
        &ldquo;{quote.text}&rdquo;
      </p>
      {quote.attribution?.trim() && (
        <p className="mt-0.5 text-[11.5px] text-slate-500">{quote.attribution}</p>
      )}
    </blockquote>
  )
}

/** A table as a real table; wide ones scroll sideways inside their own box. */
function TableBlock({ table }: { table: SectionTableBlock }) {
  const columns = table.columns ?? []
  const rows = table.rows ?? []
  return (
    <div className="mt-3">
      {table.title?.trim() && (
        <p dir="auto" className="mb-1 text-[12px] font-semibold text-slate-800">{table.title}</p>
      )}
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table dir="auto" className="w-full border-collapse text-[11.5px]">
          {columns.length > 0 && (
            <thead className="bg-slate-50">
              <tr>
                {columns.map((column, index) => (
                  <th key={index} className="whitespace-nowrap border-b border-slate-200 px-2 py-1.5 text-start font-semibold text-slate-700">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-slate-100 last:border-b-0">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="px-2 py-1 align-top text-slate-700">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** A person the section names: name, role, and their short bio. */
function PersonBlock({ person }: { person: SectionProfile }) {
  return (
    <div dir="auto" className="mt-2">
      <p className="text-[13px] font-semibold text-slate-900">
        {person.name}
        {person.role?.trim() && <span className="font-normal text-slate-500"> · {person.role}</span>}
      </p>
      {person.bio?.trim() && (
        <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600 [overflow-wrap:anywhere]">{person.bio}</p>
      )}
    </div>
  )
}

export function SectionTextView({
  sectionTitle,
  pageTitle,
  blocks,
  orientation,
  maxWidth,
}: {
  sectionTitle: string
  /** The page's own title (differs from the section's on a split section). */
  pageTitle: string
  blocks: Partial<SectionBlocks> | null | undefined
  orientation: Orientation
  /** The same width the drawn page gets, so picking a template doesn't jump the layout. */
  maxWidth: number
}) {
  const summary = sectionTextSummary(blocks)
  const narrative = blocks?.narrative_blocks ?? []
  const figures = (blocks?.numeric_data ?? []).filter(
    (figure) => figure?.label?.trim() || figure?.value_current?.trim())
  const quotes = (blocks?.pull_quotes ?? []).filter((quote) => quote?.text?.trim())
  const tables = (blocks?.tables ?? []).filter(
    (table) => (table?.rows ?? []).length > 0 || (table?.columns ?? []).length > 0)
  const people = (blocks?.profiles ?? []).filter((person) => person?.name?.trim())
  const hasNarrative = narrative.some((block) => block?.text?.trim())

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-3 border-b px-5 py-3">
        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">
            Section text
            {summary && (
              <span className="ms-2 text-[11px] font-normal text-slate-500">{summary}</span>
            )}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            {plainLayoutNotice(orientation)}
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-5">
        <article
          className="mx-auto w-full rounded-[6px] border border-slate-200 bg-white px-7 py-6 shadow-sm"
          style={{ maxWidth }}
          aria-label={`The text of ${sectionTitle}`}
        >
          <p dir="auto" className="text-[11px] font-medium text-indigo-700">{sectionTitle}</p>
          {pageTitle.trim() && pageTitle.trim() !== sectionTitle.trim() && (
            <h3 dir="auto" className="mt-1 text-[17px] font-semibold leading-snug text-slate-900">
              {pageTitle}
            </h3>
          )}

          {!hasSectionText(blocks) ? (
            <p className="mt-6 text-[13px] text-slate-500">
              This section has no text to design yet. If that looks wrong, use Re-extract above.
            </p>
          ) : (
            <div className="mt-4">
              {hasNarrative && <NarrativeText blocks={narrative} />}

              {figures.length > 0 && (
                <>
                  <GroupLabel>Key figures</GroupLabel>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {figures.map((figure, index) => <FigureTile key={index} figure={figure} />)}
                  </div>
                </>
              )}

              {quotes.length > 0 && (
                <>
                  <GroupLabel>Quotes</GroupLabel>
                  {quotes.map((quote, index) => <QuoteBlock key={index} quote={quote} />)}
                </>
              )}

              {tables.length > 0 && (
                <>
                  <GroupLabel>Tables</GroupLabel>
                  {tables.map((table, index) => <TableBlock key={index} table={table} />)}
                </>
              )}

              {people.length > 0 && (
                <>
                  <GroupLabel>People</GroupLabel>
                  {people.map((person, index) => <PersonBlock key={index} person={person} />)}
                </>
              )}
            </div>
          )}
        </article>
      </div>
    </div>
  )
}
