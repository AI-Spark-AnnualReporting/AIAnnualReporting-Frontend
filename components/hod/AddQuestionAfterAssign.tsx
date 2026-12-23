"use client"

import { useAddQuestionAfterAssign } from "@/hooks/useHod"
import { QUESTION_PLACEHOLDER, joinQuestion } from "@/lib/questionText"
import { AddQuestionCard, NewQuestionInput } from "@/components/pm/AddQuestionCard"

/* The Lead adds a question after Assign & send, until they approve.
   Answers are kept; the outline and draft are cleared on the server, so the
   Lead confirms first (inside the card). Used on the Lead's department page
   and review page. Same card as every other "add a question". */
export function AddQuestionAfterAssign({
  sessionId,
  deptName,
  submitted,
}: {
  sessionId: string
  deptName: string
  /** The department already submitted: a new question sends the report back. */
  submitted: boolean
}) {
  const add = useAddQuestionAfterAssign(sessionId)

  /** Save the question. Returns false when it fails, so the card stays open
   *  with what was typed (the hook shows the error). */
  const addQuestion = async ({ topic, text }: NewQuestionInput): Promise<boolean> => {
    try {
      // Same "Topic — question" shape as the Review questions box, so it shows a tag.
      await add.mutateAsync(joinQuestion(topic, text))
      return true
    } catch {
      return false
    }
  }

  const goesBack = submitted
    ? `${deptName} already submitted this report. Adding a question sends it back to them as "Changes requested". `
    : ""

  return (
    <div className="mt-6">
      <AddQuestionCard
        title="Add a question"
        description={
          submitted
            ? `This report is submitted. Adding a question sends it back to ${deptName}.`
            : "You can add questions until you approve this department."
        }
        withTopic
        withChoices={false}
        questionPlaceholder={QUESTION_PLACEHOLDER}
        onAdd={addQuestion}
        busy={add.isPending}
        confirmMessage={`${goesBack}This clears ${deptName}'s outline and draft; their answers are kept. They'll answer the new question and rebuild the draft.`}
        saveHint="You'll be asked to confirm before it's added."
      />
    </div>
  )
}
