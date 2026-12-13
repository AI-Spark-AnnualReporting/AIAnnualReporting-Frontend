"use client"

/**
 * The digital report's "Pages" tab: the sitemap of the report's website.
 *
 * Empty until the PM clicks "Create sitemap", which asks the AI to group the
 * report's sections into a menu. After that it shows the sitemap editor. The
 * preview works without one too (one page per section).
 *
 * This used to be the whole "Web" screen (WebShell). It moved here unchanged
 * apart from the page header, which now belongs to DigitalReportShell. The
 * draft lives in useSitemapDraft, one level up, so the shell can warn about
 * unsaved changes on Back and in the Preview tab.
 */

import { Globe, Loader2, RefreshCw, Save } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PageLoader } from "@/components/ui/spinner"
import { SitemapEditor } from "@/components/report/web/SitemapEditor"
import type { SitemapDraft } from "@/hooks/useWebSitemap"

/** The HTTP status of a failed request, if it had one. */
function errorStatus(error: unknown): number | undefined {
  const failed = error as { status?: number; response?: { status?: number } } | null
  return failed?.status ?? failed?.response?.status
}

/**
 * The sitemap editor with its Save and "Create sitemap again" bar.
 *
 * @param sitemap the draft state from useSitemapDraft
 */
export function SitemapWorkspace({ sitemap }: { sitemap: SitemapDraft }) {
  const { query, sections, draft, setDraft, dirty, createDraft, save } = sitemap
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
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-white px-5 py-2">
        {/* A minimum width, so on a narrow screen the buttons drop to their own
            line instead of squeezing this sentence into a column. */}
        <p className="min-w-[14rem] flex-1 text-xs text-muted-foreground">
          The pages and menu of the report&apos;s website. The preview uses the saved pages.
        </p>
        {draft && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => setReplaceOpen(true)}
              disabled={createDraft.isPending || save.isPending}
            >
              {createDraft.isPending ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Create sitemap again
            </Button>
            <Button
              variant="brand"
              size="sm"
              className="h-8"
              onClick={() => save.mutate(draft)}
              disabled={!dirty || save.isPending}
            >
              {save.isPending ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="mr-1.5 h-3.5 w-3.5" />
              )}
              Save
            </Button>
          </div>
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
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
            <Globe className="h-10 w-10 text-slate-300" />
            {createDraft.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Grouping your sections…
              </p>
            ) : (
              <>
                <p className="max-w-md text-sm text-muted-foreground">
                  Turn the report&apos;s sections into the pages and menu of a website. You can
                  change everything afterwards. Without a sitemap, the preview shows one page
                  per section.
                </p>
                <Button variant="brand" onClick={() => createDraft.mutate()}>
                  Create sitemap
                </Button>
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
