"use client"

import { AlertCircle, Check, ChevronDown } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { BatchOneSource } from "@/lib/api/pm"
import { cn } from "@/lib/utils"

/** The two ways a "Draft it for me" section can start in Batch 1, with their hints. */
export const BATCH_ONE_SOURCES: { value: BatchOneSource; label: string; hint: string }[] = [
  {
    value: "draft",
    label: "Draft it for me",
    hint: "The AI updates last year's text with this year's brief, concept messages and any uploaded meetings.",
  },
  {
    value: "later",
    label: "Document later",
    hint: "Leave it for now. Upload this year's text (Word or plain text) later in the Report Builder.",
  },
]

/** Shown under a "Document later" section on the Batch 1 screen. */
export const DOCUMENT_LATER_TEXT =
  "No AI draft. You add this year's document later in the Report Builder, like other manual sections."

/**
 * Batch 1 "Choose source" dropdown on a "Draft it for me" section (plan
 * batch-one-source-dropdown.md). Built like the writing-style picker: amber
 * until picked, because an unpicked source blocks Continue.
 */
export function BatchOneSourcePicker({
  title,
  source,
  onChange,
}: {
  title: string
  source: BatchOneSource | undefined
  onChange: (source: BatchOneSource) => void
}) {
  const label = BATCH_ONE_SOURCES.find((s) => s.value === source)?.label
  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-slate-500">Starts from</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Source for ${title}`}
            className={cn(
              pill,
              "border transition-colors",
              !label && "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100",
              source === "draft" && "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100",
              source === "later" && "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            {!label && <AlertCircle className="h-3 w-3" />}
            {label ?? "Choose source"}
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          {BATCH_ONE_SOURCES.map((option) => (
            <DropdownMenuItem
              key={option.value}
              className="flex items-start gap-2"
              onSelect={() => onChange(option.value)}
            >
              <Check
                className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", source !== option.value && "opacity-0")}
              />
              <span className="min-w-0">
                <span className="block text-xs font-medium">{option.label}</span>
                <span className="block text-[11px] leading-snug text-muted-foreground">{option.hint}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
