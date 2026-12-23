"use client"

/**
 * Design kit data (slice B1). The kit is re-read every couple of seconds only
 * while the server says the brand guideline is still being read, and nothing
 * here ever turns waiting into an error: the screen mirrors the server
 * (master plan §0.4).
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef } from "react"

import { customDesignApi, type BrandBoard, type BrandEvent, type DesignKit } from "@/lib/api/customDesign"
import { isWorking } from "@/lib/designKit"

const POLL_MS = 2000

export const kitKey = (cycleId: string) => ["custom-design", "kit", cycleId] as const
export const boardKey = (cycleId: string) => ["custom-design", "brand-board", cycleId] as const

export function brandRowOf(kit: DesignKit | undefined) {
  return kit?.rows.find((r) => r.key === "brand_guideline")
}

/** How long to wait before asking again after a check-in didn't get through. */
const RETRY_AFTER_ERROR_MS = 5000

/**
 * The kit rows; polls while the brand guideline is being read. A check-in that
 * doesn't get through (a server reloading, a network blip) changes nothing on
 * screen: the last good answer stays, and it simply asks again.
 */
export function useDesignKit(cycleId: string) {
  return useQuery({
    queryKey: kitKey(cycleId),
    queryFn: () => customDesignApi.getKit(cycleId),
    refetchInterval: (query) => {
      if (isWorking(brandRowOf(query.state.data)?.state)) return POLL_MS
      return query.state.status === "error" ? RETRY_AFTER_ERROR_MS : false
    },
  })
}

/**
 * The read's behind-the-scenes moments, gathered as they arrive: each poll asks
 * only for events after the last one seen and adds them to the list. A new
 * book (document) starts a fresh list.
 */
export function useBrandEvents(cycleId: string, documentId: string | undefined, working: boolean): BrandEvent[] {
  const gathered = useRef<{ documentId?: string; events: BrandEvent[] }>({ events: [] })

  const query = useQuery({
    queryKey: ["custom-design", "brand-events", cycleId, documentId],
    queryFn: async () => {
      if (gathered.current.documentId !== documentId) gathered.current = { documentId, events: [] }
      const known = gathered.current.events
      const after = known.length ? known[known.length - 1].id : 0
      const { events } = await customDesignApi.getEvents(cycleId, after)
      const seen = new Set(known.map((e) => e.id))
      gathered.current.events = [...known, ...events.filter((e) => !seen.has(e.id))]
      return gathered.current.events
    },
    enabled: Boolean(documentId),
    refetchInterval: working ? 1500 : false,
  })

  return query.data ?? []
}

export function useBrandBoard(cycleId: string, enabled: boolean) {
  return useQuery({
    queryKey: boardKey(cycleId),
    queryFn: () => customDesignApi.getBoard(cycleId),
    enabled,
    // Signed picture links last an hour; read the board again well before that.
    staleTime: 30 * 60 * 1000,
  })
}

export function useUploadBrandGuideline(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (args: { file: File; isLatest: boolean; onProgress?: (f: number) => void }) =>
      customDesignApi.uploadBrandGuideline(cycleId, args.file, args.isLatest, args.onProgress),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: kitKey(cycleId) })
      void qc.removeQueries({ queryKey: boardKey(cycleId) })
    },
  })
}

export function useBrandActions(cycleId: string) {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: kitKey(cycleId) })
    void qc.invalidateQueries({ queryKey: boardKey(cycleId) })
  }
  return {
    confirm: useMutation({
      mutationFn: (colourCodes: Record<string, string>) => customDesignApi.confirm(cycleId, colourCodes),
      onSuccess: refresh,
    }),
    // The saved colour replaces the old one in the board we already have, so the
    // card changes at once and the pictures aren't reloaded.
    setColour: useMutation({
      mutationFn: (args: { key: string; hex: string }) => customDesignApi.setColour(cycleId, args.key, args.hex),
      onSuccess: (saved) => {
        qc.setQueryData<BrandBoard>(boardKey(cycleId), (board) => {
          if (!board) return board
          const colours = board.content.colours.map((c) => (c.key === saved.key ? { ...c, ...saved } : c))
          return { ...board, content: { ...board.content, colours } }
        })
      },
    }),
    retry: useMutation({
      mutationFn: () => customDesignApi.retry(cycleId),
      onSuccess: refresh,
    }),
  }
}
