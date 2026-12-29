import { apiClient } from "./client"

/** One question with its choices. `answer` is what was typed; with options, only
 *  what was written in besides them. */
export interface SharedPageItem {
  /** Set when people can comment on this question. */
  id: string | null
  topic: string | null
  question: string
  options: { text: string; picked: boolean }[]
  answer: string | null
}

/** One block of a shared page: markdown text, or a list of questions. */
export interface SharedPageSection {
  /** Set when people can comment on this section. */
  id: string | null
  title: string | null
  tag: string | null
  text: string | null
  items: SharedPageItem[]
}

export interface SharedPage {
  title: string
  language: string
  sections: SharedPageSection[]
}

/** The latest content of the page a thread is about, read only. Works for the
 *  people in the thread; `companyId` is the thread's own company. */
export async function getSharedPage(threadId: string, companyId: string): Promise<SharedPage> {
  const { data } = await apiClient.get(`/shared-pages/${encodeURIComponent(threadId)}`, {
    headers: { "X-Company-Id": companyId },
  })
  return data
}
