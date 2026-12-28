"use client"

/**
 * The Design kit's other rows: their files, uploads, removes and the typed brief.
 *
 * Uploads live here, above the rows, so closing a row or opening the Brand board
 * never loses one. Nothing here turns waiting into an error (master plan §0.4).
 * Plan: Centriton/.claude/plans/design/design-kit-islands.md
 */

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { customDesignApi, type KitFile, type KitMaterials } from "@/lib/api/customDesign"
import { kitFileProblem, type FileKind } from "@/lib/kitMaterials"

export const materialsKey = (cycleId: string) => ["custom-design", "materials", cycleId] as const

/** How often to ask again while a linked report's pages are being read on the server. */
const PREPARING_MS = 3000

/** Everything the rows show. Signed links last an hour, so it is read again well before that. */
export function useKitMaterials(cycleId: string) {
  return useQuery({
    queryKey: materialsKey(cycleId),
    queryFn: () => customDesignApi.getMaterials(cycleId),
    staleTime: 30 * 60 * 1000,
    refetchInterval: (query) => {
      if (query.state.status === "error") return 5000
      if (query.state.data?.files.some((file) => file.preparing)) return PREPARING_MS
      return 45 * 60 * 1000
    },
  })
}

/** Using one of the uploaded reports as last year's report: which one is on its way, and why one failed. */
export function useLinkLastYear(cycleId: string) {
  const qc = useQueryClient()
  const [linking, setLinking] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const link = useCallback(async (documentId: string) => {
    if (linking) return
    setLinking(documentId)
    setProblem(null)
    try {
      const file = await customDesignApi.linkLastYearReport(cycleId, documentId)
      qc.setQueryData<KitMaterials>(materialsKey(cycleId), (kit) => kit && {
        ...kit,
        files: [...kit.files.filter((item) => item.kind !== "last_year_report"), file],
        uploaded_reports: kit.uploaded_reports?.map((report) => ({ ...report, in_use: report.id === documentId })),
      })
      // Its first page is read on the server now; asking again shows it when it's there.
      if (file.preparing) void qc.invalidateQueries({ queryKey: materialsKey(cycleId) })
    } catch (error) {
      setProblem(readError(error as MutationError, "That didn't work. Try again."))
    } finally {
      setLinking(null)
    }
  }, [cycleId, linking, qc])
  return { linking, problem, link }
}

export interface Upload {
  id: number
  kind: FileKind
  file: File
  /** 0 to 1 while sending; at 1 the server is checking the file. */
  progress: number
  state: "waiting" | "sending" | "failed"
  problem?: string
  /** False when trying again can't help (a wrong or broken file). */
  canRetry?: boolean
}

export interface RemovedFile {
  file: KitFile
  problem?: string
}

const AT_ONCE = 3
let nextUploadId = 1

export interface KitFiles {
  uploads: Upload[]
  removed: RemovedFile[]
  add: (kind: FileKind, files: File[]) => void
  retry: (id: number) => void
  dismiss: (id: number) => void
  remove: (file: KitFile) => void
  undoRemove: (file: KitFile) => void
  forgetRemoved: (kind: FileKind) => void
}

/** Uploads (three at a time), removes and undo for the kit's files. */
export function useKitFiles(cycleId: string): KitFiles {
  const qc = useQueryClient()
  const [uploads, setUploads] = useState<Upload[]>([])
  const [removed, setRemoved] = useState<RemovedFile[]>([])
  const started = useRef(new Set<number>())

  const change = useCallback((id: number, changes: Partial<Upload>) => {
    setUploads((all) => all.map((upload) => (upload.id === id ? { ...upload, ...changes } : upload)))
  }, [])

  const editFiles = useCallback((edit: (files: KitFile[]) => KitFile[]) => {
    qc.setQueryData<KitMaterials>(materialsKey(cycleId), (kit) => (kit ? { ...kit, files: edit(kit.files) } : kit))
  }, [qc, cycleId])

  // Which uploaded report is "In use" is the server's to say once last year's report changes.
  const refreshIfLastYear = useCallback((kind: FileKind) => {
    if (kind === "last_year_report") void qc.invalidateQueries({ queryKey: materialsKey(cycleId) })
  }, [qc, cycleId])

  const send = useCallback(async (upload: Upload) => {
    change(upload.id, { state: "sending", progress: 0, problem: undefined })
    try {
      const saved = await customDesignApi.addFile(cycleId, upload.kind, upload.file, (progress) => change(upload.id, { progress }))
      // The new file takes the upload's place at once; a new last-year report replaces the old one.
      editFiles((files) => [
        ...files.filter((file) => file.id !== saved.id && !(saved.kind === "last_year_report" && file.kind === saved.kind)),
        saved,
      ])
      setUploads((all) => all.filter((item) => item.id !== upload.id))
      refreshIfLastYear(saved.kind)
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status
      change(upload.id, {
        state: "failed",
        problem: readError(error as MutationError, "This didn't get through. Try again."),
        canRetry: status !== 422,
      })
    } finally {
      started.current.delete(upload.id)
    }
  }, [change, cycleId, editFiles, refreshIfLastYear])

  // Start waiting uploads as places free up.
  useEffect(() => {
    const free = AT_ONCE - started.current.size
    const waiting = uploads.filter((upload) => upload.state === "waiting" && !started.current.has(upload.id))
    for (const upload of waiting.slice(0, Math.max(0, free))) {
      started.current.add(upload.id)
      void send(upload)
    }
  }, [uploads, send])

  // A closed tab would lose files still being sent, so the browser asks first.
  const sending = uploads.some((upload) => upload.state !== "failed")
  useEffect(() => {
    if (!sending) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [sending])

  const add = useCallback((kind: FileKind, files: File[]) => {
    // Last year's report is a single file: only the first one dropped counts.
    const wanted = kind === "last_year_report" ? files.slice(0, 1) : files
    const added = wanted.map((file): Upload => {
      const problem = kitFileProblem(kind, file)
      return { id: nextUploadId++, kind, file, progress: 0, state: problem ? "failed" : "waiting", problem: problem ?? undefined, canRetry: false }
    })
    setUploads((all) => [...all, ...added])
  }, [])

  const remove = useCallback(async (file: KitFile) => {
    editFiles((files) => files.filter((item) => item.id !== file.id))
    setRemoved((all) => [...all.filter((item) => item.file.id !== file.id), { file }])
    try {
      await customDesignApi.removeFile(cycleId, file.id)
      refreshIfLastYear(file.kind)
    } catch {
      // It is still there on the server, so it comes back on screen too.
      setRemoved((all) => all.filter((item) => item.file.id !== file.id))
      editFiles((files) => [...files.filter((item) => item.id !== file.id), file])
    }
  }, [cycleId, editFiles, refreshIfLastYear])

  const undoRemove = useCallback(async (file: KitFile) => {
    try {
      await customDesignApi.restoreFile(cycleId, file.id)
      setRemoved((all) => all.filter((item) => item.file.id !== file.id))
      editFiles((files) => [...files.filter((item) => item.id !== file.id), file])
      refreshIfLastYear(file.kind)
    } catch (error) {
      const problem = readError(error as MutationError, "Couldn't bring it back. Try again.")
      setRemoved((all) => all.map((item) => (item.file.id === file.id ? { ...item, problem } : item)))
    }
  }, [cycleId, editFiles, refreshIfLastYear])

  return {
    uploads, removed, add, remove, undoRemove,
    retry: (id) => change(id, { state: "waiting" }),
    dismiss: (id) => setUploads((all) => all.filter((upload) => upload.id !== id)),
    forgetRemoved: (kind) => setRemoved((all) => all.filter((item) => item.file.kind !== kind)),
  }
}

const SAVE_AFTER_MS = 700
const TRY_AGAIN_MS = 5000

/**
 * The typed brief, saved as it is written. The browser keeps a copy until the
 * server has it, so a refresh or a lost connection never loses a word.
 */
export function useBriefDraft(cycleId: string, saved: string | undefined) {
  const qc = useQueryClient()
  const storageKey = `design-brief:${cycleId}`
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<"idle" | "saving" | "saved" | "retrying">("idle")
  const latest = useRef<string | null>(null)
  const busy = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  // save() calls itself again (after a failure, or for newer words), through this.
  const saveAgain = useRef<() => void>(() => undefined)

  const save = useCallback(async () => {
    window.clearTimeout(timer.current)
    const words = latest.current
    if (words === null || busy.current) return
    busy.current = true
    setState("saving")
    try {
      const brief = await customDesignApi.saveBrief(cycleId, words)
      qc.setQueryData<KitMaterials>(materialsKey(cycleId), (kit) => (kit ? { ...kit, brief } : kit))
      if (latest.current === words) {
        latest.current = null
        writeLocal(storageKey, null)
        setState("saved")
      }
    } catch {
      setState("retrying")
      timer.current = window.setTimeout(() => saveAgain.current(), TRY_AGAIN_MS)
    } finally {
      busy.current = false
    }
    // Words typed while that save was on its way.
    if (latest.current !== null && latest.current !== words) saveAgain.current()
  }, [cycleId, qc, storageKey])
  useEffect(() => { saveAgain.current = () => void save() }, [save])

  const write = useCallback((words: string) => {
    setText(words)
    latest.current = words
    writeLocal(storageKey, words)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), SAVE_AFTER_MS)
  }, [save, storageKey])

  // Words left unsaved by an earlier visit come back, and are saved.
  useEffect(() => {
    if (saved === undefined || latest.current !== null) return
    const left = readLocal(storageKey)
    if (left !== null && left !== saved) {
      latest.current = left
      timer.current = window.setTimeout(() => { setText(left); void save() }, 0)
    }
  }, [saved, save, storageKey])

  // Leaving the screen saves what is waiting. The browser's copy stays until that
  // save gets through, so the next visit can still bring the words back.
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    const words = latest.current
    latest.current = null
    if (words === null) return
    void customDesignApi.saveBrief(cycleId, words).then(() => {
      if (readLocal(storageKey) === words) writeLocal(storageKey, null)
    }, () => undefined)
  }, [cycleId, storageKey])

  return { text: text ?? saved ?? "", state, write, saveNow: () => void save() }
}

/** localStorage can be blocked or full; the brief still saves to the server without it. */
export function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch { /* nothing to do */ }
}

/** What the browser kept under this key, or null (also when storage is blocked). */
export function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * Loads an uploaded font into the page and returns the name to use in CSS, or
 * null until it is ready (or if the browser can't use it).
 */
export function useLiveFont(file: Pick<KitFile, "id" | "url"> | undefined): string | null {
  const name = file ? `kit-${file.id}` : null
  const url = file?.url
  const [ready, setReady] = useState<string | null>(null)
  useEffect(() => {
    if (!name || !url) return
    let current = true
    const face = new FontFace(name, `url("${url}")`)
    face.load().then((loaded) => {
      document.fonts.add(loaded)
      if (current) setReady(name)
    }, () => undefined)
    return () => {
      current = false
      document.fonts.delete(face)
    }
  }, [name, url])
  return ready === name ? ready : null
}

/** useLiveFont for several fonts at once: file id → CSS name, for the ones that are ready. */
export function useLiveFonts(files: { id: string; url?: string | null }[]): Record<string, string> {
  const [ready, setReady] = useState<Record<string, string>>({})
  const loaded = useRef(new Map<string, FontFace>())
  // By id only: a renewed link to the same font is no reason to load it again.
  const wanted = files.filter((file) => file.url).map((file) => file.id).join(",")
  const latest = useRef(files)
  useEffect(() => { latest.current = files })
  useEffect(() => {
    for (const { id, url } of latest.current) {
      if (!url || loaded.current.has(id)) continue
      const name = `kit-${id}`
      const face = new FontFace(name, `url("${url}")`)
      loaded.current.set(id, face)
      face.load().then(() => {
        // Gone from the screen meanwhile.
        if (loaded.current.get(id) !== face) return
        document.fonts.add(face)
        setReady((all) => ({ ...all, [id]: name }))
      }, () => undefined)
    }
  }, [wanted])
  useEffect(() => {
    const faces = loaded.current
    return () => {
      faces.forEach((face) => document.fonts.delete(face))
      faces.clear()
    }
  }, [])
  return ready
}
