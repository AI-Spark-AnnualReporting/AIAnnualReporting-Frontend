"use client"

import { useEffect } from "react"
import { createPortal } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import { Check, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProsePreview } from "@/components/ui/prose-preview"
import { QuestionComments, type QuestionCommenting } from "./QuestionComments"
import { statusOf } from "./shared"
import { getSharedPage, type SharedPageItem, type SharedPageSection } from "@/lib/api/sharedPages"

/** A shared page over its thread: the latest content, to read and comment on. */
export function SharedPageWindow({
  threadId,
  companyId,
  companyName,
  title,
  commenting,
  onClose,
}: {
  threadId: string
  companyId: string
  companyName: string | null
  title: string
  commenting: QuestionCommenting
  onClose: () => void
}) {
  const page = useQuery({
    queryKey: ["shared-page", threadId],
    queryFn: () => getSharedPage(threadId, companyId),
    // Always today's version, never one kept from an earlier look.
    gcTime: 0,
    retry: false,
  })

  // Escape closes this window only, not the thread under it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopImmediatePropagation()
      // Never throw away a comment someone is typing.
      if (event.target instanceof HTMLTextAreaElement) return
      onClose()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose])

  // Removed from the thread, or the page is gone: trying again can't help.
  const noAccess = statusOf(page.error) === 403 || statusOf(page.error) === 404
  const dir = page.data?.language === "arabic" ? "rtl" : "auto"

  // Above the thread window it opens from (10001).
  return createPortal(
    <div className="fixed inset-0 z-[10002] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold">{title}</h2>
            <p className="text-xs text-muted-foreground">
              {companyName ? `${companyName} · ` : ""}View only · latest version
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" autoFocus onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {page.isLoading && (
            <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          )}
          {noAccess && (
            <p className="py-12 text-center text-sm text-muted-foreground">You no longer have access to this page.</p>
          )}
          {page.isError && !noAccess && (
            <div className="space-y-3 py-12 text-center text-sm">
              <p className="text-red-700">This page couldn&apos;t be opened.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void page.refetch()}>
                Try again
              </Button>
            </div>
          )}
          {page.data?.sections.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-foreground">There is nothing on this page yet.</p>
          )}
          {page.data?.sections.map((section, index) => (
            <PageSection key={index} section={section} pageTitle={title} dir={dir} commenting={commenting} />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** One block: its heading, its text and its questions, whichever it has. */
function PageSection({
  section,
  pageTitle,
  dir,
  commenting,
}: {
  section: SharedPageSection
  /** Names a section without a heading, like the brief. */
  pageTitle: string
  dir: "rtl" | "auto"
  commenting: QuestionCommenting
}) {
  return (
    <section dir={dir}>
      {section.title && (
        <h3 className="mb-2 text-base font-bold">
          {section.title}
          {section.tag && (
            <span className="ms-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
              {section.tag}
            </span>
          )}
        </h3>
      )}
      {section.text && <ProsePreview content={section.text} dir={dir} />}
      {section.id && (
        <div className="text-sm">
          <QuestionComments
            question={{ id: section.id, text: section.title || pageTitle }}
            commenting={commenting}
          />
        </div>
      )}
      {section.items.length > 0 && (
        <ol className="divide-y rounded-xl border">
          {section.items.map((item, index) => (
            <li key={index} className="flex gap-3 px-4 py-3 text-sm">
              <span className="w-5 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{index + 1}</span>
              <div className="min-w-0 flex-1">
                {item.topic && (
                  <span className="mb-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    {item.topic}
                  </span>
                )}
                <p className="whitespace-pre-line font-medium">{item.question}</p>
                <ItemAnswer item={item} />
                {item.id && (
                  <QuestionComments question={{ id: item.id, text: item.question }} commenting={commenting} />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const CHIP = "inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-sm font-medium"
const CHIP_PICKED = "border-indigo-400 bg-indigo-50 text-indigo-700"

/** The choices as on the real page, picked ones marked, or the typed answer. */
function ItemAnswer({ item }: { item: SharedPageItem }) {
  const answered = !!item.answer || item.options.some((option) => option.picked)
  return (
    <>
      {item.options.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {item.options.map((option, index) => (
            <li key={index} className={`${CHIP} ${option.picked ? CHIP_PICKED : "bg-background"}`}>
              {option.picked && <Check className="h-3.5 w-3.5 shrink-0" aria-label="Picked" />}
              {option.text}
            </li>
          ))}
          {item.answer && (
            <li className={`${CHIP} ${CHIP_PICKED}`}>
              <Check className="h-3.5 w-3.5 shrink-0" aria-label="Written in" />
              {item.answer}
            </li>
          )}
        </ul>
      ) : (
        item.answer && <p className="mt-1 whitespace-pre-line text-muted-foreground">{item.answer}</p>
      )}
      {!answered && <p className="mt-2 text-xs italic text-muted-foreground">No answer yet</p>}
    </>
  )
}
