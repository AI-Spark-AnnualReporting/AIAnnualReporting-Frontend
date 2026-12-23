# Wrong button for the stage (AnnualReporting)
**Date:** 2026-12-23
**Status:** Approved and built 2026-12-23. Committed to `fix/button-labels`.
**Repo:** AIAnnualReporting-Frontend, branch `fix/button-labels`. No backend or database change.

15 audit issues: F3, F4, F5, F6, F7, F10b, F11, F12, F13, F14, F15, F16, F17, F18, S9.

## Step 1. Department user
| ID | File | Change |
|---|---|---|
| F3 | `department/sessions/[id]/draft/page.tsx`, `outline/page.tsx` | After submission the draft page also shows the submitted text, read-only, under the "Submission Complete" message. Button: "View submitted report" |
| F4 | `department/page.tsx` | Approved: "View submitted report", opens that page. Submitted: the same button next to "Awaiting review" (today there is no way in) |
| F5 | `department/page.tsx` | Status `hod_curation`: text "With <Lead>", no button |
| F6 | `department/sessions/[id]/page.tsx` | Cards say "View" when the session can't be edited |
| S9 | `department/sessions/[id]/insights/page.tsx` | "Include" disabled once the session can't be edited, with "Report already submitted" |

## Step 2. Department Lead (HOD)
| ID | File | Change |
|---|---|---|
| F7 | `hod/sessions/[id]/page.tsx` | Already right for Spark. A company Lead or admin is never told that the client has the questions. Read the client state for every role, lock the page the same way, show "With the client, questions are locked". Sending to the client stays Spark only |

## Step 3. PM cycle page (`pm/cycles/[id]/page.tsx`)
| ID | Change |
|---|---|
| F12 | Status `assigned`: replace "Remind" and "Escalate" with "Generate questions", which opens the Generated Questions page. If no department has questions yet, show no row button: the kickoff button at the top does it |
| F13 | "Remind All" also covers reopened departments: button, count and send all use one list |
| F18 | Banner uses the real stage. Report assembled: "Your report is ready to review". Approved: "Your report is approved". Else as today |

## Step 4. Report building
| ID | File | Change |
|---|---|---|
| F10b | `CreateDesignShell.tsx`, `DesignDownloadButton.tsx` | `locked` here means "design not open yet", the opposite of approved. Pass `approved` instead, so an approved report says "Download the report" and the file name has no "draft" |
| F11 | `ClientReviewCard.tsx` | After a resend: disabled for 48 hours, "Resent, try again in 46 hours" (from `last_reminded_at`) |
| F14 | `AssembleEntry.tsx` | Approved report: always "View Report" |
| F15 | `kickoff-direction-screen.tsx` | "Back to cycle" until every department is approved, then "Go to report builder" |
| F16 | `GenerateSection.tsx`, `AnalyzeSection.tsx` | Report built in batches: "Choose departments", opens the batch or Draft 1 screen where they are picked. Other reports keep "Go to Review Plan" |
| F17 | `findings/page.tsx` | Not Spark: text "Spark starts Draft 1", no button |

## Step 5. Tests and notes
- Put the rules in small functions in `lib/` and test them the way the repo does (`lib/*.test.ts`): resend wait, who gets a reminder, banner stage, session labels.
- Type check, lint, build, all lib tests. View-only browser check.
- Update `Features/Button Labels.md` and `Current Status.md`.

## Known limits
- S9 is only stopped on the screen; the backend still accepts "Include" after submission. It does no harm: the submitted report doesn't change.
- This repo has no page tests, only `lib` tests.

## Pending migration
None.

## Results (2026-12-23)
- Type check: 0 errors. Build passes. All 29 helper test files pass, including the new `lib/stageButtons.test.ts`. Lint: 33 before, 33 now (all older).
- F16: the "No source assigned" message is one shared component, `components/report/NoSourceAssigned.tsx`. Before Draft 1 starts it links to the cycle page ("Go to Report batches"), because the next batch's screen isn't always open.
- Seen in the browser (view only): F3, F4, F5, F6, F10b, F18, S9. Not seen: F7, F11, F12, F13, F14, F15, F16, F17 (no test data in that stage).
- Still wrong on the cycle page, not in this plan: the workflow line says "Final Report: Pending" when the report is approved.
