import { CheckCircle2, FileText, Info, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { DocLang } from "@/hooks/useDocLanguageCheck"

// One pending document row, coloured by its language-check status:
//   other    → amber (other language or both; accepted, answers still in the
//              cycle language — `languageText` says so)
//   ok       → green (cycle language)
//   checking → neutral while the check is in flight
export function DocFileRow({
  name,
  sizeKB,
  lang,
  languageText,
  onRemove,
}: {
  name: string
  sizeKB: number
  lang: DocLang
  languageText?: string | null
  onRemove: () => void
}) {
  const tone = {
    checking: { box: "border bg-card", text: "text-foreground", sub: "text-muted-foreground" },
    ok: { box: "border bg-card", text: "text-foreground", sub: "text-muted-foreground" },
    other: {
      box: "border-amber-200 bg-amber-50",
      text: "text-amber-900",
      sub: "text-amber-700",
    },
  }[lang]

  const Icon = lang === "ok" ? CheckCircle2 : lang === "other" ? Info : FileText
  const size = `${sizeKB.toFixed(1)} KB`

  return (
    <div className={cn("flex items-center gap-3 rounded-lg border p-2.5", tone.box)}>
      {lang === "checking" ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
      ) : (
        <Icon
          className={cn(
            "h-4 w-4 shrink-0",
            lang === "ok"
              ? "text-green-600 dark:text-green-400"
              : "text-amber-600",
          )}
        />
      )}
      <div className="min-w-0 flex-1">
        {/* dir="auto" so an Arabic file name reads right-to-left. */}
        <p dir="auto" className={cn("truncate text-sm font-medium", tone.text)}>
          {name}
        </p>
        <p className={cn("text-xs", tone.sub)}>
          {lang === "checking"
            ? `${size} · Checking language…`
            : lang === "other" && languageText
              ? `${size} · ${languageText}`
              : size}
        </p>
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
        onClick={onRemove}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
