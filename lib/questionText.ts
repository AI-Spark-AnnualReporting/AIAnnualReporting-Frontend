/**
 * Generated questions arrive as "Topic — the actual question?". Everywhere a
 * question is shown the topic reads as a tag and the rest as the question.
 *
 * A question without that prefix (hand-written, or a dash used mid-sentence —
 * hence the length cap on the topic) keeps its text whole.
 */
// A plain hyphen counts too — nobody types an em dash — but only when spaced,
// so a hyphenated topic ("Non-financial risks — …") still splits at the dash.
const TOPIC = /^\s*([^—–\n]{1,60}?)\s*(?:[—–]|-)\s+(\S[\s\S]*)$/

/** Inverse of `splitQuestion` — no topic gives the bare question back. */
export function joinQuestion(topic: string, question: string): string {
  const t = topic.trim()
  return t ? `${t} — ${question.trim()}` : question.trim()
}

/** A question after an edit in separate Topic and Question boxes. When nothing
 *  was changed it gives the original back as it was, whatever dash it used, so
 *  Save without a change never counts as an edit. */
export function editedQuestion(original: string, topic: string, question: string): string {
  const before = splitQuestion(original)
  const sameTopic = topic.trim() === (before.topic ?? "")
  const sameQuestion = question.trim() === before.question.trim()
  return sameTopic && sameQuestion ? original : joinQuestion(topic, question)
}

export const TOPIC_PLACEHOLDER = "Topic, e.g. Workforce Demographics"
export const QUESTION_PLACEHOLDER = "The question itself, e.g. What is the current headcount by department?"

/**
 * A Long question is one text: the question, a blank line, then 2–3 guidance
 * sentences. `{ guidance: null }` for a Short question (no blank line).
 */
export function splitGuidance(text: string): { question: string; guidance: string | null } {
  const at = text.search(/\n\s*\n/)
  if (at === -1) return { question: text, guidance: null }
  const guidance = text.slice(at).trim()
  return { question: text.slice(0, at).trim(), guidance: guidance || null }
}

/** `{ topic: null }` when the text carries no topic prefix. */
export function splitQuestion(text: string): { topic: string | null; question: string } {
  const m = TOPIC.exec(text)
  return m ? { topic: m[1], question: m[2] } : { topic: null, question: text }
}
