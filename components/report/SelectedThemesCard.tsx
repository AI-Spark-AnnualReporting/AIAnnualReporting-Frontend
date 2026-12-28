import { ThemeChipCard } from "@/components/report/ThemeChipCard"
import type { SuggestedTheme } from "@/lib/api/pm"

/** Read-only, so the card's edit callbacks have nothing to do. */
const noop = () => {}

/**
 * The suggested themes the PM selected, read-only, for the Strategic Direction
 * page. Unselected ones are left out: they never reach the AI. A theme saved
 * before `selected` existed counts as selected. Renders nothing if none are.
 */
export function SelectedThemesCard({
  themes,
  isRtl,
}: {
  themes: SuggestedTheme[]
  isRtl?: boolean
}) {
  const selected = themes.filter((theme) => theme.selected !== false && theme.title.trim())
  if (selected.length === 0) return null

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Suggested Themes
        </h2>
        <span className="text-xs text-muted-foreground">The themes selected for this report</span>
      </div>
      <div className="space-y-3">
        {selected.map((theme, index) => (
          <ThemeChipCard
            key={`${theme.title}-${index}`}
            index={index}
            theme={{ title: theme.title, keywords: theme.keywords ?? [] }}
            isRtl={isRtl}
            readOnly
            onTitleChange={noop}
            // The card shows the keywords only when this is given.
            onAddKeyword={noop}
            onRemove={noop}
          />
        ))}
      </div>
    </section>
  )
}
