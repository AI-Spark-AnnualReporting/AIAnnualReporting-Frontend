import { Info } from "lucide-react"
import { cn } from "@/lib/utils"

// Yellow, informational note for a department upload in the other language:
// the file is accepted and answers are still written in the cycle language.
// Renders nothing when `message` is null, so callers can drop it in
// unconditionally. The red LanguageMismatchAlert stays for the places that
// still block (PM kickoff/brief, Report Builder section uploads).
//
// Styling follows the amber "Information not found" box on the session page.
export function LanguageInfoNote({
  message,
  className,
}: {
  message: string | null
  className?: string
}) {
  if (!message) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4",
        className,
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-amber-900">
          File in another language
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-amber-700">
          {message}
        </p>
      </div>
    </div>
  )
}
