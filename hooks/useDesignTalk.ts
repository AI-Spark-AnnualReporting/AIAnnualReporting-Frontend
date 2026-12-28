"use client"

/**
 * Answering in the design team's chat: which question is being answered (one of the
 * guideline's, or which font does a job), the
 * words so far, and saving them. A sent answer is on screen at once; if saving
 * fails it says so and keeps the words (master plan §0.4).
 *
 * Plans: Centriton/.claude/plans/design/answer-in-chat.md and fonts-in-chat.md
 */

import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import { boardKey, useBrandBoard } from "@/hooks/useDesignKit"
import { materialsKey, useKitMaterials } from "@/hooks/useKitMaterials"
import { readError, type MutationError } from "@/hooks/useReportBuilder"
import { customDesignApi, type BrandBoard, type KitMaterials } from "@/lib/api/customDesign"
import {
  createLiveText, fontQuestions, isFontQuestion, unanswered,
  type AnswerKind, type FontQuestion, type LetterMeaning, type LiveText, type OpenQuestion, type QuestionAnswer,
} from "@/lib/designTalk"
import { fontFamilies, type FontFamily } from "@/lib/kitMaterials"

export interface DesignTalk {
  board: BrandBoard | undefined
  /** The guideline's own questions. */
  questions: OpenQuestion[]
  /** The typefaces to choose from, and the two font questions (none while there is nothing to choose). */
  fonts: { families: FontFamily[]; questions: FontQuestion[] }
  /** The question being answered now, or null. */
  topic: OpenQuestion | null
  /** Its place when going through several ("2 of 3"), or null for a single one. */
  place: { at: number; of: number } | null
  /** Where on screen the question was picked up, for its flight into the chat. */
  pickedUp: PickedUp | null
  /** Picking the next question on the board; the chat waits for it. */
  choosing: boolean
  startChoosing: () => void
  stopChoosing: () => void
  draft: LiveText
  /** Answers that didn't get through, by question, with why. */
  problems: Record<string, string>
  answer: (question: OpenQuestion, from?: HTMLElement | null) => void
  answerAll: (from?: HTMLElement | null) => void
  /** Asks for the fonts not chosen yet; for both again when they are. */
  answerFonts: (from?: HTMLElement | null) => void
  chooseFont: (family: string) => void
  write: (text: string) => void
  /** `letters`: what A, B… stand for on screen now, so "use B" still makes sense later. */
  send: (text: string, kind: AnswerKind, letters?: LetterMeaning[]) => void
  resend: (question: OpenQuestion) => void
  /** An answer saved elsewhere (Design Buddy saved it): shown everywhere, and the next question opens. */
  took: (questionKey: string, answer: QuestionAnswer) => void
  skip: () => void
  cancel: () => void
}

export interface PickedUp {
  element: HTMLElement
  /** Changes with every pick-up, so the same question flies again. */
  id: number
}

/** The words of a LiveText, re-rendering only the component that reads them. */
export function useLiveText(text: LiveText): string {
  return useSyncExternalStore(text.subscribe, text.get, () => "")
}

/**
 * @param cycleId the reporting cycle
 * @param brandReady whether the brand guideline has been read
 * @param onStart runs when an answer begins (the chat opens)
 */
export function useDesignTalk(cycleId: string, brandReady: boolean, onStart: () => void): DesignTalk {
  const qc = useQueryClient()
  const board = useBrandBoard(cycleId, brandReady).data
  const questions = useMemo(() => (brandReady ? board?.content.unsure ?? [] : []), [board, brandReady])
  const materials = useKitMaterials(cycleId).data
  const fonts = useMemo(() => {
    const files = materials?.files.filter((file) => file.kind === "font") ?? []
    const families = fontFamilies(brandReady ? board?.content.typefaces ?? [] : [], files)
    return { families, questions: families.length > 0 ? fontQuestions(materials?.font_choice) : [] }
  }, [board, brandReady, materials])
  const everything: OpenQuestion[] = [...questions, ...fonts.questions]
  const [queue, setQueue] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [pickedUp, setPickedUp] = useState<PickedUp | null>(null)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [draft] = useState(createLiveText)
  const [choosing, setChoosing] = useState(false)
  const pickUps = useRef(0)

  const topic = queue.length > 0 ? everything.find((question) => question.key === queue[0]) ?? null : null
  const documentId = board?.document_id ?? ""
  // Fonts are chosen per report; the guideline's answers belong to the guideline.
  const draftKey = (key: string) => (key.startsWith("font:") ? `design-${key}:${cycleId}` : `design-answer:${documentId}:${key}`)

  /** Put a question's unsent words (or its answer, when changing it) in the text box. */
  const fillFor = (key: string | undefined) => {
    const question = everything.find((item) => item.key === key)
    const typed = question?.answer?.kind === "text" ? question.answer.text : ""
    draft.set(question ? readLocal(draftKey(question.key)) ?? typed : "")
  }

  const begin = (keys: string[], from?: HTMLElement | null) => {
    if (keys.length === 0) return
    setQueue(keys)
    setTotal(keys.length)
    fillFor(keys[0])
    pickUps.current += 1
    setPickedUp(from ? { element: from, id: pickUps.current } : null)
    onStart()
  }

  const next = () => {
    const rest = queue.slice(1)
    setQueue(rest)
    setPickedUp(null)
    fillFor(rest[0])
  }

  /** Show an answer on the board and in the chat, wherever it came from. */
  const place = useCallback((question: OpenQuestion, answer: QuestionAnswer) => {
    const { key } = question
    if (isFontQuestion(question)) {
      qc.setQueryData<KitMaterials>(materialsKey(cycleId), (kit) => kit && ({ ...kit, font_choice: { ...kit.font_choice, [question.role]: answer } }))
      return
    }
    qc.setQueryData<BrandBoard>(boardKey(cycleId), (current) => current && ({
      ...current,
      content: { ...current.content, unsure: current.content.unsure.map((item) => (item.key === key ? { ...item, answer } : item)) },
    }))
  }, [cycleId, qc])

  const save = async (question: OpenQuestion, answer: QuestionAnswer) => {
    const { key } = question
    setProblems((all) => {
      const others = { ...all }
      delete others[key]
      return others
    })
    place(question, answer)
    try {
      const saved = isFontQuestion(question) ? await customDesignApi.saveFontChoice(cycleId, question.role, answer)
        : (await customDesignApi.answerQuestion(cycleId, key, answer.text, answer.kind, answer.letters)).answer
      if (saved) place(question, saved)
      writeLocal(draftKey(key), null)
    } catch (error) {
      // Kept in the browser too, so a refresh before it gets through loses nothing.
      if (answer.kind === "text") writeLocal(draftKey(key), answer.text)
      setProblems((all) => ({ ...all, [key]: readError(error as MutationError, "This didn't get through.") }))
    }
  }

  const cancel = useCallback(() => {
    setQueue([])
    setPickedUp(null)
    draft.set("")
  }, [draft])

  // Nothing left to pick from: the chat goes back to showing the answers.
  if (choosing && !topic && questions.length > 0 && unanswered(questions).length === 0) setChoosing(false)

  // Esc puts the reply away first, then the picking, before it closes anything else. A dialog on top goes before both.
  const talking = topic !== null || choosing
  const answering = topic !== null
  useEffect(() => {
    if (!talking) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || document.querySelector('[role="dialog"]')) return
      event.stopImmediatePropagation()
      if (answering) cancel()
      else setChoosing(false)
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [talking, answering, cancel])

  const sendAnswer = (answer: Omit<QuestionAnswer, "answered_at">) => {
    if (!topic) return
    void save(topic, { ...answer, answered_at: new Date().toISOString() })
    next()
  }

  return {
    board, questions, fonts, topic, pickedUp, draft, problems, cancel, choosing,
    startChoosing: () => { cancel(); setChoosing(true); onStart() },
    stopChoosing: () => setChoosing(false),
    place: topic && total > 1 ? { at: total - queue.length + 1, of: total } : null,
    answer: (question, from) => begin([question.key], from),
    answerAll: (from) => begin(unanswered(questions).map((question) => question.key), from),
    answerFonts: (from) => {
      const open = unanswered(fonts.questions)
      begin((open.length > 0 ? open : fonts.questions).map((question) => question.key), from)
    },
    chooseFont: (family) => sendAnswer({ text: family, kind: "font", family }),
    write: (text) => {
      draft.set(text)
      if (topic) writeLocal(draftKey(topic.key), text || null)
    },
    send: (text, kind, letters) => {
      const words = text.trim()
      if (words) sendAnswer({ text: words, kind, ...(letters?.length ? { letters } : {}) })
    },
    resend: (question) => { if (question.answer) void save(question, question.answer) },
    took: (questionKey, answer) => {
      const question = everything.find((item) => item.key === questionKey)
      if (!question) {
        // Not on screen yet (the board is still loading): read it again so the answer shows.
        void qc.invalidateQueries({ queryKey: boardKey(cycleId) })
        return
      }
      place(question, answer)
      writeLocal(draftKey(questionKey), null)
      if (topic?.key === questionKey) next()
    },
    skip: next,
  }
}

/** localStorage can be blocked or full; answering still works without it. */
function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch { /* nothing to do */ }
}

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
