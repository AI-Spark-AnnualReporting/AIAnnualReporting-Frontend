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
 * Keeping the PM's place (2026-12-16): a rebuilt website comes back on the
 * same piece; opening a topic brings a piece of that part into view; resting
 * on an instant option's card tries it on the website (choosing keeps it).
 *
 * Plans: Centriton/.claude/plans/digital-report-design-studio.md,
 * digital-report-studio-speed.md, digital-report-studio-keep-place.md
 */

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useAiStep } from "@/hooks/useAiStep"
import { useDigitalReport } from "@/hooks/useDigitalReport"
import { usePMCycleDashboard } from "@/hooks/useSessions"
import { useSitemapDraft } from "@/hooks/useWebSitemap"
import type {
  DesignPartKey, DigitalReportDraft, DigitalReportLayout, DigitalReportPreview, ReportRead, SiteDesign,
} from "@/lib/api/digitalReport"
import {
  actionErrorText, downloadBlockedReason, previewErrorText, sameLayout, saveStateOf, saveStatusText,
} from "@/lib/digitalReport"
import {
  answerName, canSwitchInstantly, changeText, designDifferences, designSummary, isTyping, isUndoKey, messageProblem,
  nextQuestion, optionName, partName, previewedDesign, pushUndo, shownDesign, targetFrom, tidyMessage,
  type OptionPreview, type UndoEntry,
} from "@/lib/digitalReportStudio"
import { SCENE_TYPE_NAMES, variantName } from "@/lib/digitalReport"
import { cn } from "@/lib/utils"

import { StudioCanvas, type StudioWork } from "./StudioCanvas"
import { StudioChat, type ChatEntry, type ChatStep } from "./StudioChat"
import { StudioPanel } from "./StudioPanel"
import { StudioEmptyState } from "./StudioEmptyState"
import styles from "./studio.module.css"

/** A chat entry before it gets its id. */
type NewEntry = ChatEntry extends infer Entry ? (Entry extends unknown ? Omit<Entry, "id"> : never) : never

/** A question the studio asks before doing something that can't be undone. */
type PendingConfirm = "undoAll" | "suggest" | "leave" | null

const NEXT_STEPS_TEXT = "Change anything: pick a topic below, select any part of the website, or type a short request."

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
  const { stateQuery, built, build, suggest, editLayout, assistant, save, download } = report
  const state = stateQuery.data
  const saved = state?.saved ?? null
  const catalogue = state?.catalogue ?? null
  const savedLayout = state?.layout ?? null
  const savedDesign = state?.design ?? catalogue?.defaults ?? null
  const design = report.draftDesign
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
  const [skippedQuestions, setSkippedQuestions] = useState(false)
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
        text: "Let's design your report's website. Four quick questions first, so the design fits." }])
    }
  }

  // ── Where the work stands ───────────────────────────────────────────────

  const sitemapSnapshot = JSON.stringify(sitemap.draft)
  const pagesOutdated = built !== null && built.sitemapSnapshot !== sitemapSnapshot
  const designChanged = design !== null && savedDesign !== null && designDifferences(savedDesign, design).length > 0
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
    : assistant.isPending
      ? "assistant"
      : fullBuild || editLayout.isPending
        ? hasWebsite ? "update" : "first"
        : null
  const busy = work !== null || save.isPending || quietBuild
  // Design options stay open while the website updates from an earlier
  // option (the latest answer wins), but not while blocks are moving.
  const designBusy = work === "first" || work === "suggest" || work === "assistant" || editLayout.isPending || save.isPending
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
    if (!hasWebsite) {
      if (work !== null || saved) return { kind: "none" }
      const question = nextQuestion(catalogue, brief)
      if (question && !skippedQuestions) return { kind: "question", question }
      return { kind: "start" }
    }
    if (target) return { kind: "target" }
    if (openTopic === "styles") return { kind: "styles" }
    if (openTopic) return { kind: "topic", part: openTopic }
    return { kind: "none" }
  }

  // ── Calls ───────────────────────────────────────────────────────────────

  /** The draft as the server wants it, with changes on top. */
  function draftWith(changes: Partial<DigitalReportDraft> = {}): DigitalReportDraft {
    return { layout: report.draftLayout, sitemap: sitemap.draft, design, brief, ...changes }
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
                    reportRead?: ReportRead) {
    clearErrors()
    retry.current = () => runBuild(draft, then, reportRead)
    const withPage = reportRead !== undefined || !websiteShowsDraft(draft)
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
    return canSwitchInstantly(catalogue, built.preview.design, draft.design ?? null)
  }

  /** Remember how to take a change back. */
  function rememberUndo(label: string, before: { design: SiteDesign | null; layout: DigitalReportLayout | null }): number {
    const id = nextId.current++
    setUndoStack((previous) => pushUndo(previous, { id, label, design: before.design, layout: before.layout }))
    return id
  }

  // Open on the saved website: build it once the saved copy and the pages have loaded.
  const openedSaved = useRef(false)
  useEffect(() => {
    if (openedSaved.current || !report.draftReady || sitemap.query.isLoading) return
    if (!saved || built !== null || build.isPending) return
    openedSaved.current = true
    // The server started reading the report when the studio opened.
    runBuild(draftWith(), undefined, "opening")
    // runBuild is a plain function of this render; the guard above makes it run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.draftReady, sitemap.query.isLoading, saved, built, build.isPending])

  // ── The first visit ─────────────────────────────────────────────────────

  function answer(question: "feel" | "readers" | "stand_out" | "colour", choice: string) {
    const next = { ...brief, [question]: choice }
    report.setDraftBrief(next)
    say({ who: "pm", kind: "text", text: answerName(catalogue, question, choice) })
    if (!nextQuestion(catalogue, next)) {
      say({ who: "assistant", kind: "text", text: "Thank you. I can suggest a whole design from your answers, or start you on the standard design." })
    }
  }

  function skipQuestions() {
    setSkippedQuestions(true)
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

  /** "Suggest a design", asking first when it would replace the PM's unsaved work. */
  function requestSuggest() {
    if (saveState === "unsaved") {
      setPendingConfirm("suggest")
      return
    }
    runSuggest()
  }

  function runSuggest() {
    setPendingConfirm(null)
    setOpenTopic(null)
    setTargetValue(null)
    clearErrors()
    const before = { design, layout: report.draftLayout }
    const hadWebsite = hasWebsite
    retry.current = runSuggest
    suggest.mutate({ draft: draftWith(), sequence: report.nextSequence() }, {
      onSuccess: ({ preview: answer }) => {
        if (answer.arranged_by_ai === false) {
          say({ who: "assistant", kind: "error",
            text: "The AI couldn't design the website this time, so the standard design is shown. No AI credits were used." })
          return
        }
        const undoId = hadWebsite ? rememberUndo("Suggested design", before) : null
        const chips = designSummary(catalogue, answer.design)
        say({ who: "assistant", kind: "changes",
          text: hadWebsite ? "Here is a fresh design." : "Here is a design based on your answers.",
          chips: chips.length ? chips : ["The standard design"], undoId })
        if (!hadWebsite) say({ who: "assistant", kind: "text", text: NEXT_STEPS_TEXT })
      },
    })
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
    say({ who: "assistant", kind: "text", text: `Undone: ${top.label}` })
    runBuild(draftWith({ design: top.design, layout: top.layout }))
  }

  /** Back to the saved copy: pages, layout and design. */
  function undoAll() {
    setPendingConfirm(null)
    setTargetValue(null)
    setUndoStack([])
    report.setDraftLayout(savedLayout)
    report.setDraftDesign(savedDesign)
    sitemap.setDraft(sitemap.saved)
    say({ who: "assistant", kind: "text", text: "Back to your saved design." })
    runBuild({ layout: savedLayout, sitemap: sitemap.saved, design: savedDesign, brief })
  }

  // ── A typed request (AI) ────────────────────────────────────────────────

  function send() {
    const text = tidyMessage(message)
    if (messageProblem(text) !== null || busy) return
    say({ who: "pm", kind: "text", text })
    setMessage("")
    clearErrors()
    assistant.reset()
    const before = { design, layout: report.draftLayout }
    assistant.mutate({ draft: draftWith(), message: text, target: targetValue, sequence: report.nextSequence() }, {
      onSuccess: ({ preview: answer }) => {
        const reply = answer.assistant
        if (!reply) return
        if (reply.cannot) {
          say({ who: "assistant", kind: "cannot", text: reply.cannot, suggestions: reply.suggestions })
          return
        }
        if (reply.changes.length === 0) {
          say({ who: "assistant", kind: "text", text: reply.reply || "Nothing needed to change.", topics: reply.suggestions })
          return
        }
        const chips = reply.changes.map((change) => changeText(catalogue, change, answer.scenes))
        const undoId = rememberUndo(chips.join(", "), before)
        say({ who: "assistant", kind: "changes", text: reply.reply, chips, undoId, topics: reply.suggestions })
      },
      onError: (error) => {
        say({ who: "assistant", kind: "error", text: actionErrorText(error, "Couldn't reach the design assistant. Try again.") })
      },
    })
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
          runBuild({ ...draft, layout: savedState.layout, design: savedState.design ?? draft.design })
        }
      },
    })
  }

  function downloadWebsite() {
    clearErrors()
    download.mutate()
  }

  const hasUnsavedWork = saveState === "unsaved" || (saveState === "none" && hasWebsite)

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
        <StudioChat
          catalogue={catalogue}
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
          thinking={assistant.isPending}
          chatBlockedReason={chatStep.reason}
          suggestBlockedReason={planStep.reason}
          hasWebsite={hasWebsite}
          message={message}
          onMessageChange={setMessage}
          onSend={send}
          onAnswer={answer}
          onSkipQuestions={skipQuestions}
          onSuggest={requestSuggest}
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
      </StudioPanel>

      <ConfirmDialog
        open={pendingConfirm === "undoAll"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Undo all your changes?"
        description="The design, the blocks and the pages go back to how they were when you last saved. Your unsaved changes are lost."
        confirmLabel="Undo all changes"
        onConfirm={undoAll}
      />
      <ConfirmDialog
        open={pendingConfirm === "suggest"}
        onOpenChange={(open) => !open && setPendingConfirm(null)}
        title="Suggest a new design?"
        description="The AI picks the fonts, colours, layouts and every block's look again. You can undo it, and nothing is saved until you save. Uses AI credits."
        confirmLabel="Suggest a design"
        variant="default"
        onConfirm={runSuggest}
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
