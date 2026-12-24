# Departments workspace: Answers step matches the department's answer page

**Date:** 2026-12-24
**Branch:** `feat/spark-departments-workspace` (both repos)
**Status:** Built 2026-12-24. Frontend tsc + eslint clean; backend 266 + 71 tests pass. Not seen in the browser. Not committed.

## Rule (from the user, 2026-12-24)
Only improve the look. Keep every feature the department's own answer page
(`app/(protected)/department/sessions/[id]/page.tsx`) has, working the same way.
Add nothing it doesn't have.

## Layout
- Smaller pinned header; counts next to step names.
- Bottom bar slimmer, no longer hides content.
- Question list 320px, names on 2 lines, tick / dot instead of pills, pinned beside the answer card, one scrollbar.
- No Documents card (user, 2026-12-24): a plain toolbar on the right above the questions: Upload Documents, View Uploaded Documents (N), Download Questions, Additional Insights (`AnswersToolbar.tsx`, was `DocumentsCard.tsx`). Mockup: https://claude.ai/artifact/RgCu6a4AkyL3Km5FbP2AZu.
- Refine with AI is an "Improve with AI" button, the last one in the toolbar (`ImproveWithAi.tsx`). Its panel floats under the button (arrow, shadow, short fade; closes with ×, Escape or a click outside): question label, "What should change?", Improve answer, then "AI's version" with Use this version (saves) / Copy / Discard. A new panel per question. The Refine row under the answer box is gone (user, 2026-12-24, after mockup version 3 and a screenshot review).
- The toolbar is pinned: the page draws it inside `WorkspaceTop`, under the step timeline, on the Answers step only. The question list's sticky offset moved to `top-[10.5rem]` to match.
- View Uploaded Documents: pop-up with tabs "From the client" / "Uploaded by us", each file with Download (`ViewDocumentsDialog.tsx`). "Uploaded by us" = the department's files minus the client's.
- Additional Insights: a button like the department page's (spinner while checking, dot when found), opening the cards in a pop-up (`InsightsButton.tsx`, was `InsightsCard.tsx`).

## Feature check: department page vs PM Answers step
| Department answer page | PM Answers step (after this change) |
|---|---|
| Upload dialog: file list, language check per file, Add more, Extract Answers (upload then read those files) | Same (`UploadDocumentsDialog.tsx`) |
| Failed extraction banner with Try again | Same |
| "The client sent N supporting documents" + View files | In the View Uploaded Documents pop-up |
| Client files read once on first open | Same |
| Download Questions (PDF) | Same, in the Documents row |
| Additional Insights button (spinner, dot) opening the cards: Include / Included, Show verbatim source | Same, in the Documents row, cards in a pop-up |
| Answer from your documents (Use as answer, Copy) / Information not found | Same |
| Ask AI to refine, expand, or rephrase + AI response (Use as answer, Copy, Discard) | Same AI call, in the floating Improve with AI panel; labels: Improve answer, AI's version, Use this version |
| Not applicable (half limit), Undo | Same |
| Language warning, Previous / Next | Same |
| Overview | Left out (user's choice 2026-12-24: not useful here) |
| Save Answer button | No button (user's choice): answers save when you leave the box, "Use as answer" saves at once, Write draft saves everything first |

Removed (were not on the department page): Fill from documents, Copy questions, Ask the department, the Additional Insights text box.

"Information not found" shows only when reading the documents really found nothing for that question (the department page also shows it when no file was ever read).

## Backend clean-up (done)
Removed `PUT /department/sessions/{id}/additional-insights/manual`: route, `ManualInsightRequest`, `save_manual_insight`, `_save_computed_insights`, the manual card helpers, the repository's `generated` flag (back to the `pre-staging` version), their tests, Postman 7.3e, and the `database.md` sentence. Spark's access to the existing insights endpoints stays.

## Files
Frontend: `page.tsx` (department page), `AnswersStep.tsx`, `DocumentsCard.tsx`, `UploadDocumentsDialog.tsx` (new), `InsightsCard.tsx`, `StepTimeline.tsx`, `WorkspaceBar.tsx`, `AskDepartment.tsx` (deleted), `hooks/useDepartmentWorkspace.ts`, `lib/api/department.ts`, `lib/departmentWorkspace.ts`, `components/department/verbatim-sources.tsx` (moved out of the department's insights page, shared, no change in behaviour).
Backend: `app/api/routes/department.py`, `app/schemas/session.py`, `app/services/session_service.py`, `app/database/repositories/session_repository.py`, two test files, `postman/complete_endpoint_collection.json`, `database.md`.


## Update 2026-12-24: Write draft in the toolbar
- Write draft (or Write draft anyway / Open draft) is the last toolbar button; "N missing · Go to next" sits before it when answers are missing.
- The Answers step has no bottom bar any more; the Questions step keeps its bar unchanged.
- Improve with AI sits in the answer card, left of Previous / Next; its panel opens upwards.
- The question list's max height grew (`calc(100vh-12rem)`) since the bottom bar is gone.

## Update 2026-12-24: Improve with AI keeps its reply
- Closing the panel or moving to another question no longer loses the AI's reply. `useImproveRequests` (in `ImproveWithAi.tsx`) is called in `AnswersStep`, above the answer cards, and keeps one request per question. A green dot on the button shows a reply is waiting.
- While the AI is working, a click outside or Escape doesn't close the panel; × still does.
- Leaving the page still loses a pending reply (the server still finishes it and uses the credits).

## Update 2026-12-24: Headings step before Draft
- New timeline step **Headings** (Questions → Answers → Headings → Draft → Facts), `components/pm/departments/HeadingsStep.tsx`. Same as the department page `department/sessions/[id]/outline`: builds headings on arrival, rename only (reuses `OutlineHeadingCard`), stale warning, lock message, Regenerate Outline (confirm), one button Generate / Open / Rebuild draft (rebuild confirm), then opens the Draft step.
- `finishedSteps` takes `headingsReady` (headings built and not older than the answers); tests added.
- Answers toolbar button is now **Next: Headings** (saves answers first). The Questions step's bottom-bar button also opens Headings.
- Draft step: the "Headings and tone" link (to the department page) is removed; with no draft, its button is "Go to Headings".

## Update 2026-12-24: Draft step side panel (parity with the department draft page)
- `DraftStep.tsx` now has the department page's right panel: **Adjust Tone** (Executive, Professional, Technical, Conversational, Formal; `useAdjustTone`, result replaces the draft and is saved at once; disabled when locked or no credits) and **Submission Checklist** (all questions answered, draft generated, content reviewed). Word count in the draft header. Submit stays in the bottom bar only.

## Update 2026-12-24: Draft actions pinned, Submit waits for changes
- The Draft step's actions (saved state, word count, Write again, Edit / Show preview, Submit draft) are one row inside the page's pinned header, under the step timeline (the page gives a slot div, `DraftStep` renders into it with `createPortal`; the floating sticky row looked bad). The bottom bar is gone from the Draft step; Send back / Approve (after submit) sit in the same row (`ReviewActions`).
- Submit is disabled with a spinner while a tone rewrite runs or the draft is saving ("Wait for the draft to finish updating"). Tone buttons and Write again are disabled while the other is running / while submitting.

## Update 2026-12-24: Unlock to edit instead of Send back (PM's own work)
- After submit, **Send back** (note + "Changes requested" notification) shows only when the department is assigned to someone else. When the PM did the work, **Unlock to edit** reopens it with the fixed note "Unlocked by the PM to make changes." (same review endpoint), and that note is not shown as "Changes needed". Approve unchanged.
- Submit pop-up: mentions headings and Facts, warns when the draft is older than the answers, and reads "Submit again?" after a reopen.

## Update 2026-12-24: one "Approve draft" for the PM's own work (replaces Unlock to edit)
- Unlock to edit was dropped: submitting to yourself and unlocking made no sense.
- When the department is NOT assigned to someone else, the Draft step's primary button is **Approve draft**: one confirmation, then submit (finalize) and approve (review "approved") one after the other, then the Facts step. If the approve call fails, the department stays submitted and **Approve** shows in the pinned row to retry.
- When it IS assigned to someone else: unchanged (they Submit; the PM Send back / Approve).

## Update 2026-12-24: Headings tick after submit / approve
- `finishedSteps`: Headings is ticked when the headings match the latest answers, or when the department is submitted / approved (headings locked and used). Tests updated.

## Update 2026-12-24: no "Answer from your documents" card
- In the workspace the documents' answer is already in the answer box, so the card (same text again, Use as answer, Copy) was removed. A small line "From your documents · file names" above the box keeps the source. "Information not found" card unchanged.

## Update 2026-12-24: "Extracting facts" loader on the Facts step
- While the facts are read after approval, `FactsStep` shows the app's `AiLoadingOverlay` (same as "Extracting your answers"): title "Extracting facts", 4 steps, ~30 s. When read, it briefly shows "Your facts are ready" / "No facts found", then the list. Polling (4 s), the 3-minute stop and "Read them again" are unchanged; already-read departments show no loader.

## Update 2026-12-24: facts count as read only after the latest approval
- The server keeps the old `department_claims_extracted_at` on a re-approval until new facts are written. `factsReadSinceApproval` (FactsStep.tsx) treats facts as read only when that time is on or after `reviewed_at`; used by the Facts step (loader, no stale list) and the Facts tick in the timeline.
- Test data: Operations (`session_d816289318bac76c`, cycle test1) reset to submitted with facts cleared, to test the loader.

## Update 2026-12-24: no "Answers approved" toast in the workspace
- `useReviewAnswers(sessionId, { quietApproval })` (hooks/useHod.ts). The workspace's Draft step passes it, since the Facts loader shows the approval worked. The HOD review page and "Sent back for changes" toast are unchanged.

## Update 2026-12-24: "Answers due" box removed from the Departments page
- It was a third copy of the cycle's questions deadline (added on this branch in `1425e4d`). The deadline stays on the cycle page (Questions Deadline card, Update) and the kickoff screen. Same endpoint, nothing else changes.
