"use client"

/**
 * The digital report's "Pages" tab: the sitemap of the report's website.
 *
 * Empty until the PM clicks "Create sitemap", which asks the AI to group the
 * report's sections into a menu. After that it shows the sitemap editor. The
 * website works without one too (one page per section).
 *
 * The edits are part of the digital report's draft: the page header's ONE
 * Save saves the pages and the website together (2026-12-14), so this tab
 * has no Save of its own. The draft lives in useSitemapDraft, one level up.
 * Controls follow the Apple design skill, like the rest of the screen.
 */

import { Globe, Loader2, RefreshCw } from "lucide-react"
import { useState } from "react"

import styles from "@/components/report/digital-report/studio/studio.module.css"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PageLoader } from "@/components/ui/spinner"
import { SitemapEditor } from "@/components/report/web/SitemapEditor"
import type { SitemapDraft } from "@/hooks/useWebSitemap"
import { cn } from "@/lib/utils"

/** The HTTP status of a failed request, if it had one. */
function errorStatus(error: unknown): number | undefined {
  const failed = error as { status?: number; response?: { status?: number } } | null
  return failed?.status ?? failed?.response?.status
}

/** A quiet pill button, pressed-in on pointer-down. */
const QUIET_BUTTON = cn(
  styles.press,
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-slate-700",
  "hover:bg-slate-900/[0.06] disabled:pointer-events-none disabled:opacity-40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
)

/**
 * The sitemap editor with its "Create sitemap again" bar.
 *
 * @param sitemap the draft state from useSitemapDraft
 */
export function SitemapWorkspace({ sitemap }: { sitemap: SitemapDraft }) {
  const { query, sections, draft, setDraft, dirty, createDraft } = sitemap
  const [replaceOpen, setReplaceOpen] = useState(false)

  /** Confirmed in the dialog: make a fresh AI sitemap in place of this one. */
  function replaceSitemap() {
    setReplaceOpen(false)
    createDraft.mutate()
  }

  if (query.isLoading) return <PageLoader />

  const notAssembled = errorStatus(query.error) === 422

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200/80 bg-white px-5 py-2">
        {/* A minimum width, so on a narrow screen the button drops to its own
            line instead of squeezing this sentence into a column. */}
        <p className="min-w-[14rem] flex-1 text-[12.5px] text-slate-500">
          The pages and menu of the report&apos;s website.{" "}
          {dirty ? "Save at the top keeps your changes." : "Changes are saved with Save at the top."}
        </p>
        {draft && (
          <button
            type="button"
            className={QUIET_BUTTON}
            onClick={() => setReplaceOpen(true)}
            disabled={createDraft.isPending}
          >
            {createDraft.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Create sitemap again
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 bg-slate-50">
        {notAssembled && (
          <EmptyMessage>
            This report has not been assembled yet. Assemble it on the report page first.
          </EmptyMessage>
        )}

        {!notAssembled && query.error && (
          <EmptyMessage>Could not load the sitemap. Please try again.</EmptyMessage>
        )}

        {!query.error && !draft && (
          <div className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-[20px] bg-white shadow-[0_1px_2px_rgb(15_23_42/0.08),0_8px_24px_-12px_rgb(15_23_42/0.3)]">
              <Globe className="h-7 w-7 text-brand" />
            </div>
            {createDraft.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Grouping your sections…
              </p>
            ) : (
              <>
                <p className="max-w-md text-[14px] leading-relaxed text-slate-600">
                  Turn the report&apos;s sections into the pages and menu of a website. You can
                  change everything afterwards. Without a sitemap, the website shows one page
                  per section.
                </p>
                <button
                  type="button"
                  onClick={() => createDraft.mutate()}
                  className={cn(
                    styles.press,
                    "inline-flex h-11 items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-semibold text-brand-foreground",
                    "shadow-[0_1px_2px_rgb(15_23_42/0.2),0_8px_20px_-10px_rgb(64_64_200/0.6)] hover:bg-brand/90",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2",
                  )}
                >
                  Create sitemap
                </button>
              </>
            )}
          </div>
        )}

        {!query.error && draft && (
          <SitemapEditor sitemap={draft} sections={sections} onChange={setDraft} />
        )}
      </div>

      <ConfirmDialog
        open={replaceOpen}
        onOpenChange={setReplaceOpen}
        title="Create the sitemap again?"
        description="The AI makes a new sitemap from the report's sections. This replaces your current sitemap and all its edits."
        confirmLabel="Replace sitemap"
        onConfirm={replaceSitemap}
      />
    </div>
  )
}

/** A centred grey sentence filling the editor area. */
function EmptyMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
    </div>
  )
}
