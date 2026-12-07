# Quiet the "Arabic report not found" console error on the Final Report page

**Date:** 2026-12-07
**Repo:** AIAnnualReporting-Frontend only. No backend, no DB.

## The problem
On `/pm/cycles/{id}/report`, Next.js dev shows a red "1 Issue" badge:
`[API Error] 404 GET .../final-report/arabic — ArabicReport ... not found`.

## Why it happens
- The page always asks "is there an Arabic edition?" (`useArabicReport` in `hooks/useReportBuilder.ts`).
- When there is none, the backend answers 404. That is the NORMAL answer: the page reads it as
  "show the Create Arabic button".
- But the shared API error logger in `lib/api/client.ts` prints EVERY failed call with
  `console.error`, and Next's dev overlay turns every `console.error` into a red "Issue".
- So an expected answer looks like a bug. It is old (fetch added 2026-10-21) and has nothing to do
  with the design reset. It only shows in dev; real users never see the overlay.

## The fix (2 files)
1. `lib/api/client.ts` — in the response error handler, skip the `console.error` when the request
   said that status is expected (a new optional request option `expectedStatuses: number[]`).
   The error is still thrown exactly as before, so every screen behaves the same.
   Add a small type declaration so TypeScript knows about the new option.
2. `lib/api/pm.ts` — `getArabicReport` passes `{ expectedStatuses: [404] }`.

## What does NOT change
- The page still gets the 404 error and still shows the Create Arabic button.
- Every other API call still logs its errors as before.
- A 500 or network failure on the Arabic call still logs (only 404 is quiet).

## What could break
- Nothing visible. Risk is only if the new option name clashed with an axios option (it does not).

## Checks
- `tsc -p tsconfig.app.json` (or the repo's tsconfig) + eslint on the 2 files.
- Open the report page of a cycle with no Arabic edition: no red badge, Create Arabic button shows.
- Open one WITH an Arabic edition: Arabic page still loads.
