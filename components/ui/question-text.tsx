import { splitGuidance, splitQuestion } from "@/lib/questionText"

/** Topic prefix of a generated question, shown as a tag. */
export function QuestionTag({ topic }: { topic: string }) {
  return (
    <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
      {topic}
    </span>
  )
}

/** Marks a question that came from an uploaded file (HOD question upload). */
export function FromDocumentTag() {
  return (
    <span className="inline-flex items-center rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-teal-700">
      From document
    </span>
  )
}

/**
 * A question with its guidance (Long questions) in smaller grey text below.
 * Drops into an existing `<p>`/`<h2>`, like QuestionText. Short questions
 * render exactly as before.
 */
export function QuestionBody({ text }: { text: string }) {
  const { question, guidance } = splitGuidance(text)
  if (!guidance) return <>{question}</>
  return (
    <>
      {question}
      <span className="mt-1.5 block whitespace-pre-line text-sm font-normal leading-relaxed text-muted-foreground">
        {guidance}
      </span>
    </>
  )
}

/**
 * Tag + question text — drops into an existing `<p>`/`<span>`, so the
 * surrounding type styles stay with the call site. `stacked` puts the tag on
 * its own line, for lists where the questions are long enough that an inline
 * tag gets lost.
 */
export function QuestionText({ text, stacked }: { text: string; stacked?: boolean }) {
  const { topic, question } = splitQuestion(text)
  if (!topic) return <QuestionBody text={question} />
  return stacked ? (
    <>
      <span className="mb-1 block">
        <QuestionTag topic={topic} />
      </span>
      <QuestionBody text={question} />
    </>
  ) : (
    <>
      <QuestionTag topic={topic} /> <QuestionBody text={question} />
    </>
  )
}
