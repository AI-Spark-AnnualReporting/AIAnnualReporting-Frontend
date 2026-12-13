"use client"

/**
 * The digital report's "Publish" tab (slice 3): put the website live at its
 * Centriyon link, publish changes as new versions, roll back, take it offline,
 * and decide whether Google may show it.
 *
 * - Anyone with the link can open it; the link has a random part, so it can't
 *   be guessed before the company releases it.
 * - It is hidden from Google until "Show on Google" is switched on.
 * - Publishing again keeps the same link; the newest versions are kept and any
 *   of them can be made live again in one click.
 *
 * Holds no data of its own: the state and the actions come from
 * DigitalReportShell (useDigitalReportState / useDigitalReportPublishing).
 */

import { Check, Copy, ExternalLink, Globe, Loader2, Power, Rocket, Undo2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import type { PublishState, PublishedVersion } from "@/lib/api/digitalReport"
import { publicLink, publishStatusText, whenText } from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

interface DigitalReportPublishProps {
  /** The publishing state, or null before the first publish (undefined while loading). */
  state: PublishState | null | undefined
  /** Centriyon's address, for the link when the server doesn't name one. */
  centriyonBase: string
  /** An action is running (publish, rollback, offline, Google switch). */
  busy: boolean
  /** Which action is running, for its spinner. */
  running: "publish" | "live" | "unpublish" | "visibility" | null
  /** The last action's failure, in words, or null. */
  errorText: string | null
  onPublish: () => void
  onMakeLive: (version: number) => void
  onUnpublish: () => void
  onSetVisibility: (isPublic: boolean) => void
}

/**
 * The Publish tab.
 *
 * @param props see DigitalReportPublishProps
 */
export function DigitalReportPublish({
  state,
  centriyonBase,
  busy,
  running,
  errorText,
  onPublish,
  onMakeLive,
  onUnpublish,
  onSetVisibility,
}: DigitalReportPublishProps) {
  /** Publish (or publish changes), after asking. */
  function publish() {
    const question = state
      ? "Publish your latest changes? The same link will show the new version straight away."
      : "Publish the website? Anyone with the link can open it. It stays hidden from Google until you switch that on."
    if (window.confirm(question)) onPublish()
  }

  /** Take the website offline, after asking. */
  function unpublish() {
    if (window.confirm("Take the website offline? The link will say the report isn't available until you publish again.")) {
      onUnpublish()
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-3xl space-y-5 px-5 py-6">
        {errorText && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {errorText}
          </div>
        )}

        {state === undefined ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : state === null ? (
          <NotPublished busy={busy} publishing={running === "publish"} onPublish={publish} />
        ) : (
          <>
            <LiveCard
              state={state}
              link={publicLink(state, centriyonBase)}
              busy={busy}
              running={running}
              onPublish={publish}
              onUnpublish={unpublish}
              onSetVisibility={onSetVisibility}
            />
            <VersionList state={state} busy={busy} onMakeLive={onMakeLive} />
          </>
        )}
      </div>
    </div>
  )
}

/** Before the first publish: what publishing does, and the button. */
function NotPublished({ busy, publishing, onPublish }: { busy: boolean; publishing: boolean; onPublish: () => void }) {
  return (
    <div className="rounded-xl border bg-white p-6 text-center shadow-sm">
      <div className="mx-auto mb-3 w-fit rounded-full bg-indigo-50 p-3">
        <Globe className="h-7 w-7 text-indigo-500" />
      </div>
      <h2 className="text-base font-semibold text-slate-900">Put the website on Centriyon</h2>
      <div className="mx-auto mt-2 max-w-lg space-y-1.5 text-sm text-muted-foreground">
        <p>Publishing gives the website its own link on Centriyon, with the arrangement you see in Preview.</p>
        <p>Anyone with the link can open it. It is hidden from Google until you switch that on.</p>
        <p>Publishing takes up to half a minute. You can publish changes, roll back or take it offline at any time.</p>
      </div>
      <Button variant="brand" className="mt-5" onClick={onPublish} disabled={busy}>
        {publishing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Rocket className="mr-1.5 h-4 w-4" />}
        {publishing ? "Publishing…" : "Publish"}
      </Button>
    </div>
  )
}

/** The live website: its link, status, Google switch and the main actions. */
function LiveCard({
  state,
  link,
  busy,
  running,
  onPublish,
  onUnpublish,
  onSetVisibility,
}: {
  state: PublishState
  link: string | null
  busy: boolean
  running: DigitalReportPublishProps["running"]
  onPublish: () => void
  onUnpublish: () => void
  onSetVisibility: (isPublic: boolean) => void
}) {
  const offline = Boolean(state.unpublished_at)
  return (
    <div className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
            offline ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700",
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", offline ? "bg-slate-400" : "bg-emerald-500")} />
          {offline ? "Offline" : "Live"}
        </span>
        <span className="text-sm text-slate-700">{publishStatusText(state)}</span>
      </div>

      {link ? <LinkRow link={link} offline={offline} /> : (
        <p className="text-sm text-muted-foreground">
          Published as <span className="font-mono">/r/{state.slug}/</span>. The public address isn&apos;t set up on this server yet.
        </p>
      )}

      <div className="flex items-start gap-3 rounded-lg border px-3 py-3">
        <Toggle
          checked={state.public}
          disabled={busy}
          labelledBy="google-label"
          describedBy="google-help"
          onChange={onSetVisibility}
        />
        <span className="min-w-0">
          <span id="google-label" className="block text-sm font-medium text-slate-900">
            Show on Google {running === "visibility" && <Loader2 className="ml-1 inline h-3.5 w-3.5 animate-spin" />}
          </span>
          <span id="google-help" className="block text-xs text-muted-foreground">
            Off: only people with the link find it. On: search engines may list it (switch on after the
            company releases the report).
          </span>
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="brand" onClick={onPublish} disabled={busy}>
          {running === "publish" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Rocket className="mr-1.5 h-4 w-4" />}
          {running === "publish" ? "Publishing…" : offline ? "Publish again" : "Publish changes"}
        </Button>
        {!offline && (
          <Button variant="outline" onClick={onUnpublish} disabled={busy}>
            {running === "unpublish" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Power className="mr-1.5 h-4 w-4" />}
            Take offline
          </Button>
        )}
      </div>
    </div>
  )
}

/** The link, with Copy and Open. */
function LinkRow({ link, offline }: { link: string; offline: boolean }) {
  const [copied, setCopied] = useState(false)

  /** Copy the link (the clipboard may be refused, e.g. on plain http). */
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.")
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
      <span className="min-w-0 flex-1 select-all break-all font-mono text-sm text-slate-800">{link}</span>
      <Button variant="outline" size="sm" className="h-8" onClick={copy}>
        {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <Button variant="outline" size="sm" className="h-8" asChild>
        <a href={link} target="_blank" rel="noopener noreferrer" title={offline ? "Opens the 'not available' page" : "Open the website"}>
          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
          Open
        </a>
      </Button>
    </div>
  )
}

/** The kept versions, newest first, each with "Make live". */
function VersionList({ state, busy, onMakeLive }: { state: PublishState; busy: boolean; onMakeLive: (n: number) => void }) {
  if (state.versions.length === 0) return null
  return (
    <div className="rounded-xl border bg-white shadow-sm">
      <div className="border-b px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-900">Versions</h3>
        <p className="text-xs text-muted-foreground">
          The newest {state.versions.length} are kept. Making an older one live is instant; nothing is rebuilt.
        </p>
      </div>
      <ul className="divide-y">
        {state.versions.map((version) => (
          <VersionRow
            key={version.n}
            version={version}
            live={version.n === state.live_version && !state.unpublished_at}
            busy={busy}
            onMakeLive={onMakeLive}
          />
        ))}
      </ul>
    </div>
  )
}

/** One version row. */
function VersionRow({
  version,
  live,
  busy,
  onMakeLive,
}: {
  version: PublishedVersion
  live: boolean
  busy: boolean
  onMakeLive: (n: number) => void
}) {
  /** Make this version live, after asking. */
  function makeLive() {
    if (window.confirm(`Make version ${version.n} the live website? The link shows it straight away.`)) {
      onMakeLive(version.n)
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">
          Version {version.n}
          {live && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Live</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {whenText(version.published_at)}
          {version.by ? ` · ${version.by}` : ""}
        </p>
      </div>
      {!live && (
        <Button variant="outline" size="sm" className="h-8" onClick={makeLive} disabled={busy}>
          <Undo2 className="mr-1.5 h-3.5 w-3.5" />
          Make live
        </Button>
      )}
    </li>
  )
}

/** An on/off switch (role="switch"); the app has no switch component of its own. */
function Toggle({
  checked,
  disabled,
  labelledBy,
  describedBy,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  labelledBy: string
  describedBy: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:opacity-50",
        checked ? "bg-indigo-600" : "bg-slate-300",
      )}
    >
      <span
        className={cn(
          "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-0.5",
        )}
      />
    </button>
  )
}
