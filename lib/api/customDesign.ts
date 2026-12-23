/**
 * Custom Design API (slice B1): the Design kit and the brand guideline.
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { apiClient } from "@/lib/api/client"

export type KitRowKey =
  | "brand_guideline" | "fonts" | "last_year_report" | "references" | "brief" | "report_content"

export type BrandState = "missing" | "uploaded" | "reading" | "ready" | "failed"

export interface KitRow {
  key: KitRowKey
  label: string
  /** Only the brand guideline works in slice B1. */
  works: boolean
  state: BrandState
  document_id?: string
  file_name?: string
  page_count?: number | null
  summary?: string | null
  error?: string | null
  confirmed?: boolean
  updated_at?: string
}

export interface DesignKit {
  rows: KitRow[]
}

export interface BrandEvent {
  id: number
  actor: string
  kind: "status" | "progress" | "found" | "error"
  content: string
  data: Record<string, unknown>
  created_at: string
}

export interface BrandEvents {
  document_id: string
  status: BrandState
  events: BrandEvent[]
}

export interface BrandColour {
  key: string
  name: string
  hex?: string
  rgb?: string
  cmyk?: string
  pantone?: string
  role?: string
  sheets?: number[]
  needs_code: boolean
  source?: string
  swatch?: { sheet: number; box: number[] } | null
}

export interface BrandItem {
  name?: string
  family?: string
  weights?: string[]
  role?: string
  use?: string
  what?: string
  recipe?: string
  notes?: string
  sheets?: number[]
  asset?: string | null
}

/** What a logo is to the company; "" when the book doesn't make it clear. */
export type LogoGroup = "main" | "division" | "related" | "ownership" | ""

export interface BrandLogo extends BrandItem {
  /** Missing on books read before logos were flagged. */
  group?: LogoGroup
}

export interface BrandDigest {
  brand_name?: string
  summary?: string
  colours: BrandColour[]
  typefaces: BrandItem[]
  logos: BrandLogo[]
  devices: BrandItem[]
  icons: { present?: boolean; style?: string; count?: number; sheets?: number[]; assets?: string[] }
  photography: string[]
  layout: string[]
  charts_tables: string[]
  tone: string[]
  rules: string[]
  arabic: string[]
  unsure: { item: string; question: string; sheets?: number[] }[]
  sheets: Record<string, { label: string; image?: string | null }>
  /** Sheets that couldn't be read. Missing on older books. */
  skipped?: number[]
}

export interface BrandBoard {
  document_id: string
  file_name?: string
  confirmed: boolean
  content: BrandDigest
  /** storage path -> signed URL */
  urls: Record<string, string>
}

const kitPath = (cycleId: string) => `/pm/cycles/${encodeURIComponent(cycleId)}/custom-design/kit`

export const customDesignApi = {
  getKit: async (cycleId: string): Promise<DesignKit> => {
    const { data } = await apiClient.get<DesignKit>(kitPath(cycleId))
    return data
  },

  /** No time limit: a 50 MB upload on a slow line must not be cut off (master plan §0.4). */
  uploadBrandGuideline: async (
    cycleId: string, file: File, isLatest: boolean, onProgress?: (fraction: number) => void,
  ): Promise<{ document_id: string; state: BrandState }> => {
    const form = new FormData()
    form.append("file", file)
    form.append("is_latest", String(isLatest))
    const { data } = await apiClient.post(`${kitPath(cycleId)}/brand-guideline`, form, {
      headers: { "Content-Type": undefined },
      timeout: 0,
      onUploadProgress: (event) => {
        if (onProgress && event.total) onProgress(event.loaded / event.total)
      },
    })
    return data
  },

  getEvents: async (cycleId: string, after: number): Promise<BrandEvents> => {
    const { data } = await apiClient.get<BrandEvents>(`${kitPath(cycleId)}/brand-guideline/events`, {
      params: { after },
    })
    return data
  },

  getBoard: async (cycleId: string): Promise<BrandBoard> => {
    const { data } = await apiClient.get<BrandBoard>(`${kitPath(cycleId)}/brand-guideline/board`)
    return data
  },

  confirm: async (cycleId: string, colourCodes: Record<string, string>) => {
    const { data } = await apiClient.post(`${kitPath(cycleId)}/brand-guideline/confirm`, {
      colour_codes: colourCodes,
    })
    return data as { confirmed: boolean }
  },

  /** Save the colour the user picked for one brand colour; returns the saved colour. */
  setColour: async (cycleId: string, colourKey: string, hex: string) => {
    const { data } = await apiClient.put(
      `${kitPath(cycleId)}/brand-guideline/colours/${encodeURIComponent(colourKey)}`,
      { hex },
    )
    return data as BrandColour
  },

  retry: async (cycleId: string) => {
    const { data } = await apiClient.post(`${kitPath(cycleId)}/brand-guideline/retry`)
    return data as { state: BrandState }
  },
}
