"use client"

/**
 * The first thing Create Design asks, every time it opens: premade templates
 * or a custom design. The two are separate ways of working and share nothing,
 * so the choice is made up front rather than hidden inside either screen.
 *
 * Plan: Centriton/.claude/plans/custom-design-entry-basic-ui.md
 */

import { ArrowLeft, ArrowRight, LayoutTemplate, Sparkles, type LucideIcon } from "lucide-react"
import Link from "next/link"

import { cn } from "@/lib/utils"

import styles from "./preview.module.css"

interface DesignModeChoiceProps {
  cycleId: string
  onUseTemplates: () => void
  onCreateCustom: () => void
}

/**
 * The two choice cards.
 *
 * @param props see DesignModeChoiceProps
 */
export function DesignModeChoice({ cycleId, onUseTemplates, onCreateCustom }: DesignModeChoiceProps) {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-4xl flex-col justify-center px-6 py-12">
      <Link
        href={`/pm/cycles/${cycleId}/report`}
        className={cn(
          styles.press,
          "mb-8 inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-slate-500",
          "hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        )}
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the report
      </Link>

      <h1 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.022em] text-slate-900">
        How would you like to design this report?
      </h1>
      <p className="mt-2 max-w-xl text-[15px] leading-[1.5] text-slate-500">
        Choose a way to work. You can come back and switch at any time; each keeps its own work.
      </p>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <ChoiceCard
          icon={LayoutTemplate}
          title="Use premade templates"
          body="Pick from ready-made page designs for each section of your report. Quick, consistent and ready to download."
          action="Choose templates"
          onPick={onUseTemplates}
        />
        <ChoiceCard
          icon={Sparkles}
          title="Create a custom design"
          body="Work with an AI creative director and art director. Share your brief and brand, and get a design concept made for you."
          action="Start a custom design"
          onPick={onCreateCustom}
          featured
        />
      </div>
    </div>
  )
}

interface ChoiceCardProps {
  icon: LucideIcon
  title: string
  body: string
  action: string
  onPick: () => void
  /** The custom option wears the assistant's orb, so it reads as the AI path. */
  featured?: boolean
}

/**
 * One large, fully clickable choice.
 *
 * @param props see ChoiceCardProps
 */
function ChoiceCard({ icon: Icon, title, body, action, onPick, featured = false }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        styles.choiceCard,
        "group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 text-start",
        "hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid h-11 w-11 place-items-center rounded-xl",
          featured ? cn(styles.orb, "text-white") : "bg-slate-100 text-slate-700",
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="mt-5 text-[19px] font-semibold leading-[1.25] tracking-[-0.014em] text-slate-900">
        {title}
      </span>
      <span className="mt-2 flex-1 text-[14px] leading-[1.55] text-slate-500">{body}</span>
      <span className="mt-6 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand">
        {action}
        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
      </span>
    </button>
  )
}
