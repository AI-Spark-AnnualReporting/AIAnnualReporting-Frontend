"use client"

/**
 * "Select a template for your digital report" (2026-12-17).
 *
 * The first time a PM ever opens the digital report: one screen, a box per
 * template (Showcase, Minimal). Each box is a short live copy of the website
 * made of THIS report's own content (the cover and the first pages), drawn by
 * the page engine and scrollable inside the box; hovering it says "Scroll to
 * see it". Picking one stores it at once and opens the studio on it. The same
 * screen comes back from the panel's "Switch template".
 *
 * Plan: Centriton/.claude/plans/digital-report-templates.md
 */

import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Check, Loader2, Mouse, RotateCcw } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { getDigitalReportTemplateSample, type TemplateKey, type WebsiteTemplate } from "@/lib/api/digitalReport"
import { cn } from "@/lib/utils"

import styles from "./studio.module.css"

/** The width the sample is drawn at (a laptop screen), then scaled down to fit its box. */
const SAMPLE_WIDTH = 1440

interface TemplateChooserProps {
  cycleId: string
  cycleName: string
  templates: WebsiteTemplate[]
  /** The template in use (Switch template), or null on the first visit. */
  current: TemplateKey | null
  /** The template being stored right now, or null. */
  choosing: TemplateKey | null
  /** Storing the choice failed, in words; or null. */
  errorText: string | null
  onChoose: (template: TemplateKey) => void
  /** Leave: the studio's back (first visit) or close the chooser (Switch template). */
  onBack: () => void
  backLabel: string
  /** A line under the title (Switch template says what happens to the AI design). */
  note?: string | null
}

/** The sample's HTML from the server's answer, or "" when it has none. */
function sampleHtml(answer: unknown): string {
  const raw = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>
  return typeof raw.html === "string" ? raw.html : ""
}

/**
 * The chooser.
 *
 * @param props see TemplateChooserProps
 */
export function TemplateChooser(props: TemplateChooserProps) {
  return (
    <div className={cn(styles.studio, "fixed inset-0 z-50 overflow-y-auto bg-[#eef0f4]")}>
      <div className="mx-auto flex min-h-full w-full max-w-[1560px] flex-col px-8 pb-10 pt-6">
        <header className="flex items-center gap-3">
          <button type="button" onClick={props.onBack} aria-label={props.backLabel}
                  className={cn(styles.press, "grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-white hover:text-slate-900",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40")}>
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">Digital report</p>
            {props.cycleName && <p className="truncate text-[13px] text-slate-500">{props.cycleName}</p>}
          </div>
        </header>

        <div className="mt-6">
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.02em] text-slate-900">
            Select a template for your digital report
          </h1>
          <p className="mt-1.5 max-w-[70ch] text-[14.5px] leading-relaxed text-slate-500">
            Both are filled with your report&apos;s own content. Scroll inside one to explore it, then pick the one
            you like. You can customise its fonts, colours and every block afterwards.
          </p>
          {props.note && <p className="mt-2 max-w-[70ch] text-[13px] leading-snug text-slate-500">{props.note}</p>}
          {props.errorText && (
            <p role="alert" className="mt-3 inline-block rounded-[10px] bg-red-50 px-3 py-2 text-[13px] text-red-700">{props.errorText}</p>
          )}
        </div>

        <div className="mt-6 grid flex-1 grid-cols-2 gap-6">
          {props.templates.map((template) => (
            <TemplateCard key={template.key} cycleId={props.cycleId} template={template}
                          current={props.current} choosing={props.choosing} onChoose={props.onChoose} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** One template: its live sample, its name and line, and "Use this template". */
function TemplateCard({ cycleId, template, current, choosing, onChoose }: {
  cycleId: string; template: WebsiteTemplate; current: TemplateKey | null; choosing: TemplateKey | null
  onChoose: (template: TemplateKey) => void
}) {
  const sample = useQuery({
    queryKey: ["digital-report-template-sample", cycleId, template.key],
    queryFn: async () => sampleHtml(await getDigitalReportTemplateSample(cycleId, template.key)),
    staleTime: 10 * 60_000,
    retry: 1,
  })
  const inUse = current === template.key
  const busy = choosing !== null
  return (
    <article aria-label={`${template.name} template`}
             className="flex min-w-0 flex-col rounded-[22px] bg-white p-3 shadow-[0_1px_2px_rgb(15_23_42/0.05),0_12px_32px_-18px_rgb(15_23_42/0.35)] ring-1 ring-slate-900/5">
      <SamplePreview html={sample.data ?? ""} loading={sample.isLoading} failed={sample.isError}
                     onRetry={() => void sample.refetch()} name={template.name} />
      <div className="flex items-center gap-4 px-2 pb-1 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.01em] text-slate-900">
            {template.name}
            {inUse && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">In use</span>}
          </h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-slate-500">{template.line}</p>
        </div>
        <button type="button" onClick={() => onChoose(template.key)} disabled={busy || inUse}
                className={cn(styles.press, "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-[14px] font-semibold",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2",
                  inUse ? "bg-slate-100 text-slate-500" : "bg-brand text-white shadow-sm hover:bg-brand/90 disabled:opacity-50")}>
          {choosing === template.key ? <Loader2 className="h-4 w-4 animate-spin" /> : inUse ? <Check className="h-4 w-4" /> : null}
          {choosing === template.key ? "Setting it up…" : inUse ? "In use" : "Use this template"}
        </button>
      </div>
    </article>
  )
}

/**
 * The sample in its box: drawn at laptop width in a locked (sandboxed) frame,
 * scaled down to the box, scrollable inside it. "Scroll to see it" on hover.
 */
function SamplePreview({ html, loading, failed, onRetry, name }: {
  html: string; loading: boolean; failed: boolean; onRetry: () => void; name: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ scale: 0.5, height: 900 })

  useEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const scale = element.clientWidth / SAMPLE_WIDTH || 0.5
      setSize({ scale, height: Math.round(element.clientHeight / scale) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} className="group/preview relative aspect-[16/10] w-full overflow-hidden rounded-[14px] bg-slate-100 ring-1 ring-slate-900/5">
      {html ? (
        <>
          <iframe
            title={`${name} template, filled with your report`}
            srcDoc={html}
            sandbox="allow-scripts"
            className="absolute left-0 top-0 border-0 bg-white"
            style={{ width: SAMPLE_WIDTH, height: size.height, transform: `scale(${size.scale})`, transformOrigin: "0 0" }}
          />
          <span role="tooltip"
                className="pointer-events-none absolute left-1/2 top-3 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1.5 text-[12.5px] font-semibold text-white opacity-0 shadow-lg transition-opacity duration-200 group-hover/preview:opacity-100 group-focus-within/preview:opacity-100">
            <Mouse className="h-3.5 w-3.5" />
            Scroll to see it
          </span>
        </>
      ) : failed ? (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div>
            <p className="text-[13.5px] text-slate-600">This preview couldn&apos;t be made just now.</p>
            <button type="button" onClick={onRetry}
                    className={cn(styles.press, "mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand hover:bg-brand/10")}>
              <RotateCcw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        </div>
      ) : (
        <div aria-hidden className="absolute inset-0 flex flex-col gap-4 p-8">
          <span className={cn(styles.shimmer, "h-6 w-28 rounded-lg")} />
          <span className={cn(styles.shimmer, "mt-auto h-14 w-3/4 rounded-xl")} />
          <span className={cn(styles.shimmer, "h-4 w-1/2 rounded-lg")} />
          {loading && <span className="sr-only">Filling the {name} template with your report…</span>}
        </div>
      )}
    </div>
  )
}
