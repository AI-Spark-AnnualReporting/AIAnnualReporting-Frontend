/**
 * Custom Design API (slice B1): the Design kit and the brand guideline.
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { apiClient } from "@/lib/api/client"
import type { AnswerKind, FontRole, LetterMeaning, OpenQuestion, QuestionAnswer } from "@/lib/designTalk"
import type { FileKind, FontFacts, ReportFacts } from "@/lib/kitMaterials"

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
  unsure: OpenQuestion[]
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
  /** storage path of a cut-out -> signed URL of its small picture. Missing for some older books. */
  thumbs?: Record<string, string>
}

/** One file in the kit (a font, last year's report, a reference or a brief). */
export interface KitFile {
  id: string
  kind: FileKind
  file_name: string
  size: number | null
  page_count: number | null
  created_at: string
  url?: string | null
  /** A small picture of a PDF's first page. */
  preview?: string | null
  font?: FontFacts | null
  /** Last year's report linked from the uploaded reports (not uploaded here). */
  source?: "uploaded_reports"
  /** The linked report's year, e.g. "FY-2024". */
  period?: string | null
  /** The linked report was deleted from the uploaded reports. */
  missing?: boolean
  /** Its page count and first page are still being read; ask again shortly. */
  preparing?: boolean
}

/** An annual report the company uploaded at onboarding or on Upload Previous Reports. */
export interface UploadedReport {
  id: string
  file_name: string
  size: number | null
  /** "FY-2024", "FY-unknown" or null */
  period: string | null
  year: number | null
  created_at: string | null
  in_use: boolean
  url?: string | null
}

/** Everything the kit's other rows show. */
export interface KitMaterials {
  files: KitFile[]
  /** The uploaded annual report PDFs from before this report's year, newest first. Missing on older servers. */
  uploaded_reports?: UploadedReport[]
  brief: { text: string; updated_at: string | null }
  /** Which font does which job on this report. */
  font_choice?: Partial<Record<FontRole, QuestionAnswer | null>>
  kickoff_brief: string
  report: ReportFacts
}

/** One saved message of the chat with the design team (plan: design/saved-chat.md). */
export interface SavedChatMessage {
  id: number
  /** "user" now; the directors' replies come later. */
  actor: string
  text: string
  /** The id the browser gave it before sending, or null. */
  client_id: string | null
  created_at: string
}

const kitPath = (cycleId: string) => `/pm/cycles/${encodeURIComponent(cycleId)}/custom-design/kit`
const chatPath = (cycleId: string) => `/pm/cycles/${encodeURIComponent(cycleId)}/custom-design/chat/messages`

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

  /** Save the user's answer to one of the guideline's questions. */
  answerQuestion: async (cycleId: string, key: string, text: string, kind: AnswerKind, letters?: LetterMeaning[]) => {
    const { data } = await apiClient.put(
      `${kitPath(cycleId)}/brand-guideline/questions/${encodeURIComponent(key)}`,
      { text, kind, letters: letters?.map(({ letter, key: colour, looks_like }) => ({ letter, key: colour, looks_like })) },
    )
    return data as OpenQuestion
  },

  retry: async (cycleId: string) => {
    const { data } = await apiClient.post(`${kitPath(cycleId)}/brand-guideline/retry`)
    return data as { state: BrandState }
  },

  getMaterials: async (cycleId: string): Promise<KitMaterials> => {
    const { data } = await apiClient.get<KitMaterials>(`${kitPath(cycleId)}/materials`)
    return data
  },

  /** No time limit, like the brand guideline: a large file on a slow line must not be cut off. */
  addFile: async (cycleId: string, kind: FileKind, file: File, onProgress: (fraction: number) => void) => {
    const form = new FormData()
    form.append("kind", kind)
    form.append("file", file)
    const { data } = await apiClient.post(`${kitPath(cycleId)}/files`, form, {
      headers: { "Content-Type": undefined },
      timeout: 0,
      onUploadProgress: (event) => {
        if (event.total) onProgress(event.loaded / event.total)
      },
    })
    return data as KitFile & { already_added: boolean }
  },

  /** Use one of the uploaded annual reports as last year's report; returns the kit's new file. */
  linkLastYearReport: async (cycleId: string, documentId: string) => {
    const { data } = await apiClient.post(`${kitPath(cycleId)}/last-year-report/link`, { document_id: documentId })
    return data as KitFile
  },

  removeFile: async (cycleId: string, id: string) => {
    await apiClient.delete(`${kitPath(cycleId)}/files/${encodeURIComponent(id)}`)
  },

  restoreFile: async (cycleId: string, id: string) => {
    await apiClient.post(`${kitPath(cycleId)}/files/${encodeURIComponent(id)}/restore`)
  },

  /** Save which font does one job: a font of the kit (`family`), typed words, or left to the directors. */
  saveFontChoice: async (cycleId: string, role: FontRole, answer: Pick<QuestionAnswer, "text" | "kind" | "family">) => {
    const { data } = await apiClient.put(`${kitPath(cycleId)}/font-choice/${role}`, { kind: answer.kind, text: answer.text, family: answer.family })
    return data as QuestionAnswer
  },

  saveBrief: async (cycleId: string, text: string) => {
    const { data } = await apiClient.put(`${kitPath(cycleId)}/brief`, { text })
    return data as KitMaterials["brief"]
  },

  /** The report's saved chat, oldest first. */
  getChatMessages: async (cycleId: string) => {
    const { data } = await apiClient.get<{ messages: SavedChatMessage[] }>(chatPath(cycleId))
    return data.messages
  },

  /** Save a message. The same clientId sent again is saved once (a retry is safe). */
  sendChatMessage: async (cycleId: string, text: string, clientId: string) => {
    const { data } = await apiClient.post<SavedChatMessage>(chatPath(cycleId), { text, client_id: clientId })
    return data
  },
}
