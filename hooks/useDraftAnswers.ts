import { useCallback, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { pmApi, type GenerateBriefAnswer, type SurveyQuestionsResponse } from "@/lib/api/pm"

/** Wait this long after the last change before saving. */
const SAVE_DELAY_MS = 800

export type DraftStatus = "idle" | "saving" | "saved" | "failed"

/**
 * Saves the questionnaire answers while Spark fills them in, so a shared page
 * shows them and a refresh keeps them.
 *
 * @param answers what is on screen now
 * @param enabled false while Spark isn't the one answering
 * @returns how the last save went, for the footer
 */
export function useDraftAnswers(
  cycleId: string,
  answers: GenerateBriefAnswer[],
  enabled: boolean,
): DraftStatus {
  const qc = useQueryClient()
  const [status, setStatus] = useState<DraftStatus>("idle")
  // Saves run one after another, so an older one can never land last.
  const queue = useRef<Promise<void>>(Promise.resolve())
  // Set while a change is waiting for its save.
  const waiting = useRef<GenerateBriefAnswer[] | null>(null)

  const save = useCallback(
    (next: GenerateBriefAnswer[]) => {
      waiting.current = null
      setStatus("saving")
      queue.current = queue.current.then(async () => {
        try {
          await pmApi.saveDraftAnswers(cycleId, next)
          // Coming back to the page reads this cache, not the server.
          qc.setQueryData<SurveyQuestionsResponse>(
            ["pm", "survey-questions", cycleId],
            (saved) => saved && { ...saved, answers: next },
          )
          setStatus("saved")
        } catch {
          setStatus("failed")
        }
      })
    },
    [cycleId, qc],
  )

  const key = JSON.stringify(answers)
  const savedKey = JSON.stringify(
    qc.getQueryData<SurveyQuestionsResponse>(["pm", "survey-questions", cycleId])?.answers ?? [],
  )

  useEffect(() => {
    if (!enabled || key === savedKey) {
      waiting.current = null
      return
    }
    const next = JSON.parse(key) as GenerateBriefAnswer[]
    waiting.current = next
    const timer = setTimeout(() => save(next), SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [enabled, key, savedKey, save])

  // Leaving the page: save what is still waiting.
  useEffect(
    () => () => {
      if (waiting.current) save(waiting.current)
    },
    [save],
  )

  return status
}
