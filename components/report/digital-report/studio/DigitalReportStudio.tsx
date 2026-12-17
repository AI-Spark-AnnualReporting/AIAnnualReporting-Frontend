"use client"

/**
 * The digital report DESIGN STUDIO: the whole window, the website on the
 * left, a guided conversation on the right.
 *
 * - The website's design is twelve parts (fonts, colour, cover…), each for
 *   the whole site, so every combination stays one design language.
 * - First visit: four quick questions, then "Suggest a design" (AI) or the
 *   standard design. Later: topics with option cards (no AI), "Select" to
 *   pick any piece of the website and change it, and one short typed request
 *   at a time (the assistant, AI credits).
 * - Every change is undoable (this session only), and nothing is saved until
 *   Save. Save and Download are never both on (one saved copy, no history).
 *
 * The studio is a fixed layer over the app's own bars (dialogs and toasts
 * still sit above it). Design: the Apple design skill (one filled button at
 * a time, instant press feedback, critically damped motion, materials only
 * over the website).
 *
 * Speed (2026-12-15): an option that only switches a style (most of them)
 * shows on the website at once; the build behind it asks for no page and
 * only brings the new Saved / Unsaved state. Everything else builds the
 * website again, from a report read the server keeps for the studio's
 * clicks (Rebuild reads the report again).
 *
 * The AI designer (2026-12-16): every typed request goes to a LangGraph graph
 * on the server that writes the design itself (CSS, JavaScript, structure),
 * part by part. Its events stream into a run card in the chat, and each
 * finished part lands on the website at once; the parts still being designed
 * pulse. The old option menu sits in a "Fine-tune" drawer.
 *
 * Keeping the PM's place (2026-12-16): a rebuilt website comes back on the
 * same piece; opening a topic brings a piece of that part into view; resting
 * on an instant option's card tries it on the website (choosing keeps it).
 *
 * Plans: Centriton/.claude/plans/digital-report-design-studio.md,
 * digital-report-studio-speed.md, digital-report-studio-keep-place.md
 */

import { ArrowLeft, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useAiStep } from "@/hooks/useAiStep"
import { useDigitalReport } from "@/hooks/useDigitalReport"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useSitemapDraft } from "@/hooks/useWebSitemap"
import type {
  AiDesign, DesignPartKey, DigitalReportDraft, DigitalReportLayout, DigitalReportPreview, ReportRead, SiteDesign,
  TemplateKey,
} from "@/lib/api/digitalReport"
import { streamDesigner } from "@/lib/api/digitalReportDesigner"
import {
  applyDesignerEvent, isContinueRequest, partialDesign, pendingParts, sameAiDesign, startRun, unfinishedParts,
  type DesignRun,
} from "@/lib/digitalReportDesigner"
import {
  actionErrorText, downloadBlockedReason, partsOfTemplate, previewErrorText, sameLayout, saveStateOf, saveStatusText,
} from "@/lib/digitalReport"
import {
  answerName, canSwitchInstantly, designDifferences, designSummary, isTyping, isUndoKey, messageProblem,
  optionName, partName, previewedDesign, pushUndo, shownDesign, targetFrom, tidyMessage,
  type OptionPreview, type UndoEntry,
} from "@/lib/digitalReportStudio"
import { SCENE_TYPE_NAMES, variantName } from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

import { StudioCanvas, type LiveMessage, type StudioWork } from "./StudioCanvas"
import { StudioChat, type ChatEntry, type ChatStep } from "./StudioChat"
import { StudioPanel } from "./StudioPanel"
import { StudioEmptyState } from "./StudioEmptyState"
import { StudioOptions } from "./StudioOptions"
import { TemplateChooser } from "./TemplateChooser"
import styles from "./studio.module.css"

/** A chat entry before it gets its id. */
type NewEntry = ChatEntry extends infer Entry ? (Entry extends unknown ? Omit<Entry, "id"> : never) : never

/** A question the studio asks before doing something that can't be undone. */
type PendingConfirm = "undoAll" | "leave" | null
/** What a design run started from (its Undo step goes back to this). */
type RunBefore = { design: SiteDesign | null; layout: DigitalReportLayout | null; aiDesign: AiDesign | null }

const NEXT_STEPS_TEXT = "Ask for any change in your own words, or select a part of the website first."

/**
 * The studio of one cycle.
 *
 * @param cycleId the reporting cycle
 */
export function DigitalReportStudio({ cycleId }: { cycleId: string }) {
  const router = useRouter()
  const { data: pmData } = usePMCycleDashboard(cycleId)
  const cycleName = (pmData as { cycle?: { cycle_name?: string } } | undefined)?.cycle?.cycle_name ?? ""

  const sitemap = useSitemapDraft(cycleId)
  const report = useDigitalReport(cycleId)
  const { stateQuery, built, build, suggest, editLayout, save, download } = report
  const state = stateQuery.data
  const saved = state?.saved ?? null
  const catalogue = state?.catalogue ?? null
  const savedLayout = state?.layout ?? null
  const savedDesign = state?.design ?? catalogue?.defaults ?? null
  const savedAiDesign = state?.ai_design ?? null
  // The website template (2026-12-17): null = never opened, so "Select a template" comes first.
  // Plan: Centriton/.claude/plans/digital-report-templates.md
  const template: TemplateKey | null = state ? state.template ?? null : null
  const templateInfo = catalogue?.templates.find((item) => item.key === (template ?? "showcase")) ?? null
  const allowedParts = partsOfTemplate(catalogue, template ?? "showcase")
  const design = report.draftDesign
  const aiDesign = report.draftAiDesign
  const brief = report.draftBrief
  const preview = built?.preview ?? null
  const scenes = preview?.scenes ?? {}
  const hasWebsite = preview !== null

  const chatStep = useAiStep("annual.digital_report.chat")
  const planStep = useAiStep("annual.digital_report.plan")

  const [tab, setTab] = useState<"website" | "pages">("website")
  const [panelOpen, setPanelOpen] = useState(true)
  const [picking, setPicking] = useState(false)
  const [targetValue, setTargetValue] = useState<string | null>(null)
  const target = targetFrom(targetValue)
  // A design part's options, or "styles" for the style directions.
  const [openTopic, setOpenTopic] = useState<DesignPartKey | "styles" | null>(null)
  // The right panel: the design options (default), or the AI designer's chat ("Create your own template").
  const [panelMode, setPanelMode] = useState<"options" | "ai">("options")
  const [switchingTemplate, setSwitchingTemplate] = useState(false)
  const [entries, setEntries] = useState<ChatEntry[]>([])
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([])
  const [message, setMessage] = useState("")
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null)
  const [greeted, setGreeted] = useState(false)
  // Opening a topic asks the website to show a piece of that part (a new id = a new request).
  const [showRequest, setShowRequest] = useState<{ part: DesignPartKey; id: number } | null>(null)
  // The option card the PM rests on, tried on the website; and the pause before it changes.
  const [hovered, setHovered] = useState<(OptionPreview & { step: string }) | null>(null)
  const hoverTimer = useRef<number | undefined>(undefined)
  // The AI designer: its runs (one per request), the one running, what it put on the website live,
  // and whether the old option menu (Fine-tune) is open.
  const [runs, setRuns] = useState<Record<number, DesignRun>>({})
  const [activeRunId, setActiveRunId] = useState<number | null>(null)
  const [liveMessages, setLiveMessages] = useState<LiveMessage[]>([])
  const [fineTuneOpen, setFineTuneOpen] = useState(false)
  const designAbort = useRef<AbortController | null>(null)
  const nextId = useRef(1)
  const retry = useRef<(() => void) | null>(null)

  /** Add lines to the conversation. */
  function say(...lines: NewEntry[]) {
    setEntries((previous) => [...previous, ...lines.map((line) => ({ ...line, id: nextId.current++ }) as ChatEntry)])
  }

  // The first words, once the saved state has loaded (during render: no empty first frame).
  if (!greeted && report.draftReady) {
    setGreeted(true)
    if (state?.saved) {
      const chips = designSummary(catalogue, report.draftDesign)
      setEntries([
        { id: nextId.current++, who: "assistant", kind: "text", text: "Welcome back. Here is your saved design.",
          chips: chips.length ? chips : ["The standard design"] },
        { id: nextId.current++, who: "assistant", kind: "text", text: NEXT_STEPS_TEXT },
      ])
    } else {
      setEntries([{ id: nextId.current++, who: "assistant", kind: "text",
        text: "Let's design your report's website. Describe the feel you want, or pick an idea below." }])
    }
  }

  // ── Where the work stands ───────────────────────────────────────────────

  const sitemapSnapshot = JSON.stringify(sitemap.draft)
  const pagesOutdated = built !== null && built.sitemapSnapshot !== sitemapSnapshot
  const designChanged = (design !== null && savedDesign !== null && designDifferences(savedDesign, design).length > 0) ||
    !sameAiDesign(aiDesign, savedAiDesign)
  const designing = activeRunId !== null && runs[activeRunId]?.status === "running"
  // A build of instant options draws no page: the website already shows the
  // change, so nothing covers or dims it (Save waits for it, a second at most).
  const quietBuild = build.isPending && build.variables?.withPage === false
  const fullBuild = build.isPending && !quietBuild
  const saveState = saveStateOf({
    saved,
    previewFingerprint: preview?.fingerprint ?? null,
    pagesChanged: sitemap.dirty || pagesOutdated,
    layoutChanged: !sameLayout(report.draftLayout, savedLayout) || designChanged,
    draftPending: build.isPending,
  })
  const work: StudioWork = suggest.isPending
    ? "suggest"
    : fullBuild || editLayout.isPending
        ? hasWebsite ? "update" : "first"
        : null
  const busy = work !== null || save.isPending || quietBuild || designing
  // Design options stay open while the website updates from an earlier
  // option (the latest answer wins), but not while blocks are moving.
  const designBusy = work === "first" || work === "suggest" || editLayout.isPending || save.isPending || designing
  const canSave = (saveState === "unsaved" || saveState === "changed" || (saveState === "none" && hasWebsite)) &&
    !busy && report.draftReady
  const downloadBlocked = downloadBlockedReason(saveState, hasWebsite)
  const canvasError = build.error ? previewErrorText(build.error)
    : suggest.error ? previewErrorText(suggest.error)
      : editLayout.error ? actionErrorText(editLayout.error, "Couldn't change the block. Try again.")
        : null
  const panelError = save.error ? actionErrorText(save.error, "Couldn't save. Try again.")
    : download.error ? actionErrorText(download.error, "Couldn't download the website. Try again.")
      : null

  const topUndoId = undoStack.length ? undoStack[undoStack.length - 1].id : null
  // What the website should look like now (with a hovered instant option tried on, unless the
  // studio is busy); the canvas switches the instant parts of it at once. A card that vanished
  // (Esc closed its topic, the selection changed) never says the pointer left, so a preview
  // only counts while the topic or selection it came from is still open.
  const step = `${openTopic ?? ""}|${targetValue ?? ""}`
  const triedOn = previewedDesign(catalogue, design, designBusy || hovered?.step !== step ? null : hovered)
  const shown = triedOn ? shownDesign(triedOn, preview?.repairs ?? []) : null

  /** The live step at the end of the conversation. */
  function currentStep(): ChatStep {
    if (designing) return { kind: "none" }
    if (!hasWebsite) return work !== null || saved ? { kind: "none" } : { kind: "start" }
    if (target) return { kind: "target" }
    if (fineTuneOpen && openTopic === "styles") return { kind: "styles" }
    if (fineTuneOpen && openTopic && openTopic !== "styles") return { kind: "topic", part: openTopic }
    if (!aiDesign && Object.keys(runs).length === 0) return { kind: "start" }
    return { kind: "none" }
  }

  // ── Calls ───────────────────────────────────────────────────────────────

  /** The draft as the server wants it, with changes on top. */
  function draftWith(changes: Partial<DigitalReportDraft> = {}): DigitalReportDraft {
    return { layout: report.draftLayout, sitemap: sitemap.draft, design, brief, ai_design: aiDesign, ...changes }
  }

  /** Forget the last failure of every call before starting one. */
  function clearErrors() {
    build.reset()
    suggest.reset()
    editLayout.reset()
    save.reset()
    download.reset()
  }

  /**
   * Build the website from a draft; `then` runs with the new preview.
   *
   * @param reportRead "opening" (the studio just opened) or "fresh"
   *        (Rebuild): how recent the server's read of the report must be.
   *        Such a build always draws the page.
   */
  function runBuild(draft: DigitalReportDraft, then?: (preview: DigitalReportPreview) => void,
                    reportRead?: ReportRead, forcePage = false) {
    clearErrors()
    retry.current = () => runBuild(draft, then, reportRead, forcePage)
    // forcePage: the website on screen holds parts the AI designer put there live; draw it afresh.
    const withPage = forcePage || reportRead !== undefined || !websiteShowsDraft(draft)
    build.mutate({ draft, sequence: report.nextSequence(), withPage, reportRead },
      { onSuccess: (result) => then?.(result.preview) })
  }

  /**
   * True when the website on screen can show this draft by itself: the same
   * pages and blocks, and only instant options changed (the canvas switches
   * them at once). Never while a build that draws a page is on its way: its
   * page must not be skipped.
   */
  function websiteShowsDraft(draft: DigitalReportDraft): boolean {
    if (!built || fullBuild) return false
    if (JSON.stringify(draft.sitemap ?? null) !== built.sitemapSnapshot) return false
    if (!sameLayout(draft.layout, built.preview.layout)) return false
    if (!sameAiDesign(draft.ai_design ?? null, built.preview.ai_design ?? null)) return false
    return canSwitchInstantly(catalogue, built.preview.design, draft.design ?? null)
  }

  /** Remember how to take a change back. */
  function rememberUndo(label: string, before: { design: SiteDesign | null; layout: DigitalReportLayout | null;
                                              aiDesign?: AiDesign | null }): number {
    const id = nextId.current++
    setUndoStack((previous) => pushUndo(previous, {
      id, label, design: before.design, layout: before.layout, aiDesign: before.aiDesign ?? aiDesign,
    }))
    return id
  }

  // Open on the saved website: build it once the saved copy and the pages have loaded.
  const openedSaved = useRef(false)
  useEffect(() => {
    if (openedSaved.current || !report.draftReady || sitemap.query.isLoading) return
    // A saved website, or a template just picked (the first visit builds it at once).
    if ((!saved && !template) || built !== null || build.isPending) return
    openedSaved.current = true
    // The server started reading the report when the studio opened.
    runBuild(draftWith(), undefined, "opening")
    // runBuild is a plain function of this render; the guard above makes it run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.draftReady, sitemap.query.isLoading, saved, template, built, build.isPending])

  // ── The first visit ─────────────────────────────────────────────────────

  function answer(question: "feel" | "readers" | "stand_out" | "colour", choice: string) {
    const next = { ...brief, [question]: choice }
    report.setDraftBrief(next)
    say({ who: "pm", kind: "text", text: answerName(catalogue, question, choice) })
    if (catalogue?.brief_questions.every((question) => next[question.key])) {
      say({ who: "assistant", kind: "text", text: "Thank you. I can suggest a whole design from your answers, or start you on the standard design." })
    }
  }

  function skipQuestions() {
    say({ who: "assistant", kind: "text", text: "No problem. You can change everything later." })
  }

  /** "Start from the standard design": the defaults, with the colour the PM picked. */
  function startStandard() {
    if (!catalogue) return
    const standard: SiteDesign = { ...catalogue.defaults }
    if (brief.colour) standard.colour = brief.colour
    report.setDraftDesign(standard)
    runBuild(draftWith({ design: standard, layout: null }), () => {
      say({ who: "assistant", kind: "text", text: "Here is the standard design. " + NEXT_STEPS_TEXT })
    })
  }

  // ── The AI designer (2026-12-16) ────────────────────────────────────────
  // Plan: Centriton/.claude/plans/digital-report-ai-designer.md

  /** Add one live message for the website(s) on screen (a finished part, the parts still pending). */
  function pushLive(message: Record<string, unknown>) {
    setLiveMessages((previous) => [...previous, { id: previous.length + 1, message }])
  }

  /**
   * Ask the AI designer: the whole website ("design my website"), or, once it
   * has designed, a change to it ("make the cover bolder"). A short "continue"
   * / "finish the rest" when some parts aren't finished designs only those.
   * The run streams: the checklist and narration fill the run card, and each
   * finished part lands on the website at once. On a first visit the standard
   * website is built at the same time, so there is something to design on.
   */
  function startDesign(text: string) {
    if (designing || !report.draftReady) return
    if (text && unfinishedParts(aiDesign).length > 0 && isContinueRequest(text)) {
      finishTheRest(text)
      return
    }
    beginRun(aiDesign && hasWebsite && text ? "change" : "design", text, [])
  }

  /** Design only the parts the current design hasn't finished, in its own direction and look. */
  function finishTheRest(text = "") {
    const unfinished = unfinishedParts(aiDesign)
    if (designing || !report.draftReady || unfinished.length === 0) return
    beginRun("continue", text, unfinished)
  }

  /** A new run card and its stream. */
  function beginRun(kind: DesignRun["kind"], text: string, continueParts: string[]) {
    const runId = nextId.current++
    const holder = { run: startRun(runId, kind, text) }
    setRuns((previous) => ({ ...previous, [runId]: holder.run }))
    setActiveRunId(runId)
    setLiveMessages([])
    setOpenTopic(null)
    stopPreview()
    say({ who: "pm", kind: "text", text: text || (kind === "continue" ? "Finish the rest" : "Design my website") },
      { who: "assistant", kind: "run", runId })
    setMessage("")
    clearErrors()
    if (!hasWebsite && !build.isPending) runBuild(draftWith({ layout: null, ai_design: null }))
    streamRun(holder, kind, text, continueParts, { design, layout: report.draftLayout, aiDesign }, draftWith())
  }

  /**
   * One stream of a run. A dropped connection never loses work: what already
   * landed is kept and the run quietly picks up the rest (once); after that,
   * or when the server stops part-way, the finished parts are kept and the
   * card offers Finish the rest. (The first real run, 2026-12-16, threw 8
   * minutes of work away on a network blip.)
   */
  function streamRun(holder: { run: DesignRun }, kind: DesignRun["kind"], text: string, continueParts: string[],
                     before: RunBefore, draft: DigitalReportDraft) {
    const runId = holder.run.id
    const controller = new AbortController()
    designAbort.current = controller
    const update = (next: DesignRun) => {
      holder.run = next
      setRuns((previous) => ({ ...previous, [runId]: next }))
    }
    const request = { kind, request: text, target: kind === "change" ? targetValue : null, draft, continueParts }
    void streamDesigner(cycleId, request, (event) => {
      if (controller.signal.aborted) return
      if (event.event === "error") {
        if (event.lost && holder.run.resumed < 1) {
          pickUp(holder, kind, text, continueParts, before, draft, update)
          return
        }
        if (keepWhatLanded(holder, before, draft, update)) return
      }
      update(applyDesignerEvent(holder.run, event))
      if (event.event === "look") pushLive({ type: "ai-part", part: "look", style: event.style })
      if (event.event === "part_done") pushLive({ type: "ai-part", part: event.part, ...event.live })
      if (event.event === "plan" || event.event === "part_started" || event.event === "part_done" ||
          event.event === "part_failed") {
        pushLive({ type: "ai-pending", parts: pendingParts(holder.run) })
      }
      if (event.event === "done" && event.aiDesign) finishDesign(holder.run, event.aiDesign, before, draft)
      if (event.event === "error") {
        pushLive({ type: "ai-pending", parts: [] })
        // Whatever landed live goes away: the website is drawn again from the draft.
        if (built) runBuild(draft, undefined, undefined, true)
      }
    }, controller.signal).finally(() => {
      if (designAbort.current !== controller) return     // a newer stream carries this run on
      setActiveRunId((current) => (current === runId ? null : current))
      setRuns((previous) => {
        const latest = previous[runId]
        if (!latest || latest.status !== "running") return previous
        return { ...previous, [runId]: { ...latest, status: "failed", error: "The AI designer couldn't finish this time." } }
      })
    })
  }

  /** The connection dropped: carry on from what landed (the same run card), or start the request again. */
  function pickUp(holder: { run: DesignRun }, kind: DesignRun["kind"], text: string, continueParts: string[],
                  before: RunBefore, draft: DigitalReportDraft, update: (run: DesignRun) => void) {
    const partial = partialDesign(holder.run, before.aiDesign)
    update({ ...holder.run, resumed: holder.run.resumed + 1,
      narration: [...holder.run.narration, "Picking up where it stopped…"].slice(-8) })
    if (partial && partial.brief && (partial.pending ?? []).length > 0) {
      streamRun(holder, "continue", "", partial.pending ?? [], before, { ...draft, ai_design: partial })
    } else if (partial && (partial.pending ?? []).length === 0 && Object.keys(holder.run.pieces).length > 0) {
      finishDesign({ ...holder.run, status: "done", result: partial }, partial, before, draft)
      update({ ...holder.run, status: "done", result: partial, pending: [] })
    } else {
      streamRun(holder, kind, text, continueParts, before, draft)
    }
  }

  /**
   * The run stopped part-way (the server, or the connection twice): keep what
   * landed as the new design, with the rest marked unfinished. False when
   * nothing landed (the run then ends as failed, nothing changed).
   */
  function keepWhatLanded(holder: { run: DesignRun }, before: RunBefore, draft: DigitalReportDraft,
                          update: (run: DesignRun) => void): boolean {
    const landed = Object.keys(holder.run.pieces).length > 0 || holder.run.lookCss !== null
    const partial = landed ? partialDesign(holder.run, before.aiDesign) : null
    if (!partial) return false
    const label = holder.run.kind === "design" ? "New AI design" : `AI change: ${holder.run.request}`.slice(0, 70)
    rememberUndo(label, before)
    report.setDraftAiDesign(partial)
    update({ ...holder.run, status: "partial", result: partial, pending: partial.pending ?? [], error: "" })
    setLiveMessages([])
    runBuild({ ...draft, ai_design: partial }, undefined, undefined, true)
    return true
  }

  /** A run finished: its design becomes the draft (one Undo step), drawn afresh. */
  function finishDesign(run: DesignRun, result: AiDesign, before: RunBefore, draft: DigitalReportDraft) {
    const label = run.kind === "design" ? "New AI design" : `AI change: ${run.request}`.slice(0, 70)
    rememberUndo(label, before)
    report.setDraftAiDesign(result)
    setLiveMessages([])
    runBuild({ ...draft, ai_design: result }, undefined, undefined, true)
  }

  /** Stop the run: nothing it made is kept, the website goes back to the draft. */
  function stopDesign() {
    if (activeRunId === null) return
    designAbort.current?.abort()
    setRuns((previous) => {
      const run = previous[activeRunId]
      return run ? { ...previous, [activeRunId]: { ...run, status: "stopped" } } : previous
    })
    setActiveRunId(null)
    pushLive({ type: "ai-pending", parts: [] })
    if (built) runBuild(draftWith(), undefined, undefined, true)
  }

  /** Go back to the design an earlier run made (one Undo step). */
  function restoreVersion(runId: number) {
    const result = runs[runId]?.result
    if (!result || designing) return
    rememberUndo("Back to an earlier version", { design, layout: report.draftLayout, aiDesign })
    report.setDraftAiDesign(result)
    say({ who: "assistant", kind: "text", text: "Back to that version." })
    runBuild(draftWith({ ai_design: result }), undefined, undefined, true)
  }

  // ── Changes (no AI) ─────────────────────────────────────────────────────

  /**
   * One style direction: every part at once. On the first visit it is the
   * first build (saved straight away, like the standard design); later it is
   * one change, undone in one step.
   */
  function chooseDirection(key: string) {
    const direction = catalogue?.directions.find((item) => item.key === key)
    if (!direction) return
    const next: SiteDesign = { ...direction.design }
    if (!hasWebsite) {
      report.setDraftDesign(next)
      say({ who: "pm", kind: "text", text: direction.name })
      runBuild(draftWith({ design: next, layout: null }), () => {
        say({ who: "assistant", kind: "text", text: `Here is the ${direction.name} style. ` + NEXT_STEPS_TEXT })
      })
      return
    }
    if (design && designDifferences(design, next).length === 0) return
    const label = `Style → ${direction.name}`
    const undoId = rememberUndo(label, { design, layout: report.draftLayout })
    report.setDraftDesign(next)
    say({ who: "assistant", kind: "changes", text: direction.line, chips: [label], undoId })
    runBuild(draftWith({ design: next }))
  }

  /**
   * The PM rests on an option card (or leaves it: null). A short pause before
   * trying it on, a slightly longer one before taking it off, so sweeping
   * across the cards doesn't make the website flicker.
   */
  function previewOption(part: DesignPartKey, option: string | null) {
    window.clearTimeout(hoverTimer.current)
    const from = step
    hoverTimer.current = window.setTimeout(() => setHovered(option ? { part, option, step: from } : null), option ? 110 : 160)
  }

  /** Stop trying an option on, at once (it was chosen, or its topic closed). */
  function stopPreview() {
    window.clearTimeout(hoverTimer.current)
    setHovered(null)
  }

  useEffect(() => () => window.clearTimeout(hoverTimer.current), [])

  function chooseOption(part: DesignPartKey, option: string) {
    stopPreview()
    if (!design || design[part] === option) return
    const label = `${partName(catalogue, part)} → ${optionName(catalogue, part, option)}`
    const undoId = rememberUndo(label, { design, layout: report.draftLayout })
    const next = { ...design, [part]: option }
    report.setDraftDesign(next)
    say({ who: "assistant", kind: "changes", text: "", chips: [label], undoId })
    runBuild(draftWith({ design: next }))
  }

  function editBlock(sceneId: string, edit: { look?: string; direction?: "up" | "down" }) {
    const scene = scenes[sceneId]
    if (!scene) return
    const name = SCENE_TYPE_NAMES[scene.type] ?? "Block"
    const label = edit.look ? `${name} → ${variantName(scene.type, edit.look)}` : `${name} moved ${edit.direction}`
    const undoId = rememberUndo(label, { design, layout: report.draftLayout })
    say({ who: "assistant", kind: "changes", text: "", chips: [label], undoId })
    clearErrors()
    const request = edit.look
      ? { action: "variant" as const, scene: sceneId, variant: edit.look }
      : { action: "move" as const, scene: sceneId, direction: edit.direction ?? "up" }
    const draft = draftWith()
    retry.current = () => editLayout.mutate({ draft, edit: request, sequence: report.nextSequence() })
    editLayout.mutate({ draft, edit: request, sequence: report.nextSequence() })
  }

  /**
   * Take back the newest change. Works while the website is still updating
   * from an earlier change (quick presses each take one step back; the
   * latest build wins), but not while blocks move or the AI works.
   */
  function undoLast() {
    const top = undoStack[undoStack.length - 1]
    if (!top || designBusy) return
    setUndoStack((previous) => previous.slice(0, -1))
    report.setDraftDesign(top.design)
    report.setDraftLayout(top.layout)
    const previousAi = top.aiDesign === undefined ? aiDesign : top.aiDesign
    report.setDraftAiDesign(previousAi)
    say({ who: "assistant", kind: "text", text: `Undone: ${top.label}` })
    runBuild(draftWith({ design: top.design, layout: top.layout, ai_design: previousAi }))
  }

  /** Back to the saved copy: pages, layout and design. */
  function undoAll() {
    setPendingConfirm(null)
    setTargetValue(null)
    setUndoStack([])
    report.setDraftLayout(savedLayout)
    report.setDraftDesign(savedDesign)
    report.setDraftAiDesign(savedAiDesign)
    sitemap.setDraft(sitemap.saved)
    say({ who: "assistant", kind: "text", text: "Back to your saved design." })
    runBuild({ layout: savedLayout, sitemap: sitemap.saved, design: savedDesign, brief, ai_design: savedAiDesign },
      undefined, undefined, true)
  }

  // ── A typed request (AI) ────────────────────────────────────────────────

  function send() {
    const text = tidyMessage(message)
    if (messageProblem(text) !== null || busy) return
    startDesign(text)
  }

  // ── Save, Download, leave ───────────────────────────────────────────────

  function saveDraft() {
    clearErrors()
    const draft = draftWith()
    save.mutate(draft, {
      onSuccess: (savedState) => {
        toast.success("Digital report saved")
        setUndoStack([])
        if (!built || built.preview.fingerprint !== savedState.saved?.fingerprint) {
          runBuild({ ...draft, layout: savedState.layout, design: savedState.design ?? draft.design,
            ai_design: savedState.ai_design ?? null })
        }
      },
    })
  }

  function downloadWebsite() {
    clearErrors()
    download.mutate()
  }

  const hasUnsavedWork = saveState === "unsaved" || (saveState === "none" && hasWebsite) || designing

  function goBack() {
    if (hasUnsavedWork) {
      setPendingConfirm("leave")
      return
    }
    router.push(`/pm/cycles/${cycleId}/create-design`)
  }

  // Leaving or reloading the tab with unsaved work asks first.
  useEffect(() => {
    if (!hasUnsavedWork) return
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [hasUnsavedWork])

  // ── Keys: Esc steps back, Cmd/Ctrl+Z undoes (not while typing) ──────────

  const keyHandlers = useRef({ picking, targetValue, openTopic, undoLast })
  useEffect(() => {
    keyHandlers.current = { picking, targetValue, openTopic, undoLast }
  })
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const current = keyHandlers.current
      if (event.key === "Escape") {
        if (document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu']")) return
        if (current.picking) setPicking(false)
        else if (current.targetValue) setTargetValue(null)
        else if (current.openTopic) setOpenTopic(null)
        return
      }
      if (isUndoKey(event) && !isTyping(event.target as HTMLElement | null)) {
        event.preventDefault()
        current.undoLast()
      }
    }
    window.addEventListener("keydown", handleKey)
    return () => window.removeEventListener("keydown", handleKey)
  }, [])

  // ── Templates (2026-12-17) ──────────────────────────────────────────────

  /** Store the template now (the first visit's pick, or Switch template); a switch draws the website again. */
  function pickTemplate(key: TemplateKey) {
    const switching = template !== null
    report.chooseTemplate.mutate(key, {
      onSuccess: () => {
        setSwitchingTemplate(false)
        setTargetValue(null)
        if (switching) runBuild(draftWith(), undefined, "fresh")
      },
    })
  }

  // ── Selection on the page ───────────────────────────────────────────────

  function handlePick(value: string) {
    if (!targetFrom(value)) return
    setTargetValue(value)
    setPicking(false)
    setOpenTopic(null)
    setPanelOpen(true)
  }

  function handleFocusScene(id: string) {
    setTargetValue((current) => (current && current.startsWith("scene:") ? `scene:${id}` : current))
  }

  const chooseError = report.chooseTemplate.isError
    ? "Your choice couldn't be saved. Check your connection and try again." : null
  // Until the saved state has loaded it isn't known whether this is the first visit (the
  // template chooser) or the studio: show neither, so neither flashes before the other.
  if (!state && stateQuery.isPending) {
    return (
      <div role="status" className={cn(styles.studio, "fixed inset-0 z-40 grid place-items-center bg-[#e8eaef]")}>
        <span className="inline-flex items-center gap-2.5 text-[14px] font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening the digital report…
        </span>
      </div>
    )
  }
  if (state && template === null && catalogue && catalogue.templates.length > 0) {
    return (
      <TemplateChooser cycleId={cycleId} cycleName={cycleName} templates={catalogue.templates} current={null}
                       choosing={report.chooseTemplate.isPending ? report.chooseTemplate.variables ?? null : null}
                       errorText={chooseError} onChoose={pickTemplate}
                       onBack={() => router.push(`/pm/cycles/${cycleId}/create-design`)} backLabel="Back to Create Design" />
    )
  }
  const showChat = panelMode === "ai" || designing

  return (
    <div className={cn(styles.studio, "fixed inset-0 z-40 flex overflow-hidden bg-[#e8eaef]")}>
      <StudioCanvas
        tab={tab}
        preview={preview}
        sequence={built?.sequence ?? null}
        work={work}
        errorText={canvasError}
        onRetry={() => retry.current?.()}
        pagesOutdated={pagesOutdated}
        onRebuild={() => runBuild(draftWith(), undefined, "fresh")}
        onShowPages={() => runBuild(draftWith())}
        catalogue={catalogue}
        shownDesign={shown}
        showRequest={showRequest}
        liveMessages={liveMessages}
        picking={picking}
        onPickingChange={setPicking}
        target={targetValue}
        onPick={handlePick}
        onPickCancel={() => {
          setPicking(false)
          setTargetValue(null)
        }}
        onFocusScene={handleFocusScene}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((open) => !open)}
        sitemap={sitemap}
        emptyState={<StudioEmptyState firstVisit={!saved} />}
      />
      <StudioPanel
        open={panelOpen}
        onHide={() => setPanelOpen(false)}
        cycleName={cycleName}
        onBack={goBack}
        saveState={saveState}
        saveText={saveStatusText(saveState, saved)}
        saving={save.isPending}
        canSave={canSave}
        onSave={saveDraft}
        downloadBlocked={downloadBlocked}
        downloading={download.isPending}
        onDownload={downloadWebsite}
        canUndoAll={saveState === "unsaved" && saved !== null}
        onUndoAll={() => setPendingConfirm("undoAll")}
        busy={busy}
        tab={tab}
        onTab={setTab}
        pagesUnsaved={sitemap.dirty}
        errorText={panelError}
      >
        {showChat ? (
          // Column items all the way down, so the chat's own layout works: its conversation scrolls
          // and the text box stays at the bottom of the panel.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-slate-200/80 px-3 py-2">
              <button type="button" onClick={() => setPanelMode("options")} disabled={designing}
                      className={cn(styles.press, "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40")}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to options
              </button>
              <span className="ms-auto text-[11.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">Your own template</span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
          <StudioChat
            catalogue={catalogue}
            allowedParts={allowedParts}
            fineTuneAvailable={false}
            design={design}
            brief={brief}
            repairs={preview?.repairs ?? []}
            entries={entries}
            step={currentStep()}
            topUndoId={topUndoId}
            scenes={scenes}
            target={target}
            busy={busy}
            designBusy={designBusy}
            thinking={false}
            chatBlockedReason={aiDesign ? chatStep.reason : planStep.reason}
            suggestBlockedReason={planStep.reason}
            runs={runs}
            designing={designing}
            aiDesign={aiDesign}
            fineTuneOpen={fineTuneOpen}
            onToggleFineTune={() => {
              setFineTuneOpen((open) => !open)
              setOpenTopic(null)
              stopPreview()
            }}
            onDesign={startDesign}
            onStopDesign={stopDesign}
            onRestoreVersion={restoreVersion}
            onFinishRest={() => finishTheRest()}
            onRetryRun={(runId) => {
              const run = runs[runId]
              if (!run) return
              if (run.kind === "continue") finishTheRest()
              else startDesign(run.request)
            }}
            hasWebsite={hasWebsite}
            message={message}
            onMessageChange={setMessage}
            onSend={send}
            onAnswer={answer}
            onSkipQuestions={skipQuestions}
            onSuggest={() => startDesign("")}
            onStandard={startStandard}
            onOpenTopic={(part) => {
              setOpenTopic(part)
              stopPreview()
              if (part) {
                setTargetValue(null)
                // Show what is being changed: the website brings a piece of this part into view.
                setShowRequest({ part, id: nextId.current++ })
              }
            }}
            onOpenStyles={(open) => {
              setOpenTopic(open ? "styles" : null)
              if (open) setTargetValue(null)
            }}
            onChooseDirection={chooseDirection}
            onChooseOption={chooseOption}
            onPreviewOption={previewOption}
            onChooseLook={(sceneId, look) => editBlock(sceneId, { look })}
            onMove={(sceneId, direction) => editBlock(sceneId, { direction })}
            onClearTarget={() => setTargetValue(null)}
            onUndo={undoLast}
          />
            </div>
          </div>
        ) : (
          <StudioOptions
            catalogue={catalogue}
            design={design}
            repairs={preview?.repairs ?? []}
            scenes={scenes}
            target={target}
            busy={busy}
            designBusy={designBusy}
            hasWebsite={hasWebsite}
            allowedParts={allowedParts}
            template={templateInfo}
            onSwitchTemplate={() => setSwitchingTemplate(true)}
            onCreateOwn={() => setPanelMode("ai")}
            createBlockedReason={aiDesign ? chatStep.reason : planStep.reason}
            hasAiDesign={aiDesign !== null}
            canUndo={topUndoId !== null}
            onUndo={undoLast}
            onOpenPart={(part) => setShowRequest({ part, id: nextId.current++ })}
            onChooseDirection={chooseDirection}
            onChooseOption={chooseOption}
            onPreviewOption={previewOption}
            onChooseLook={(sceneId, look) => editBlock(sceneId, { look })}
            onMove={(sceneId, direction) => editBlock(sceneId, { direction })}
            onClearTarget={() => setTargetValue(null)}
          />
        )}
      </StudioPanel>

      {switchingTemplate && catalogue && (
        <TemplateChooser cycleId={cycleId} cycleName={cycleName} templates={catalogue.templates} current={template}
                         choosing={report.chooseTemplate.isPending ? report.chooseTemplate.variables ?? null : null}
                         errorText={chooseError} onChoose={pickTemplate} onBack={() => setSwitchingTemplate(false)}
                         backLabel="Back to the studio"
                         note={aiDesign ? "Your own (AI) design stays on the website; ask the AI to adapt it to the new template if it needs it." : null} />
      )}
      <ConfirmDialog
        open={pendingConfirm === "undoAll"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Undo all your changes?"
        description="The design, the blocks and the pages go back to how they were when you last saved. Your unsaved changes are lost."
        confirmLabel="Undo all changes"
        onConfirm={undoAll}
      />
      <ConfirmDialog
        open={pendingConfirm === "leave"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Leave without saving?"
        description="You have unsaved changes to the digital report. They are lost if you leave now."
        confirmLabel="Leave without saving"
        onConfirm={() => {
          setPendingConfirm(null)
          router.push(`/pm/cycles/${cycleId}/create-design`)
        }}
      />
    </div>
  )
}
