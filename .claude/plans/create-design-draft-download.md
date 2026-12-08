# Create Design: draft download (PDF / IDML)

**Date:** 2026-12-07
**Status:** BUILT, committed on `pre-staging` (d8e11ce), NOT pushed. Frontend only — no backend, no DB.

## What
A "Download" button in Create Design's top bar (next to Customize / Re-extract all) with two options:
PDF ("to share") and InDesign .idml ("for designers"). Purpose: a draft of the design to share and discuss,
while the PM keeps editing it. Uses the existing `POST /pm/cycles/{id}/render?format=pdf|idml` (no sign-off
needed server-side; the report page's Export only shows after sign-off).

## When it is ready
In the report's saved orientation (the one on screen = the one the export prints):
- Cover has a design; Contents page has a design (landscape always has its defaults).
- Every designable section: prepared (extracted), not changed since it was designed (the export refuses a
  stale design and prints plain), and has a template (a retired template counts as none).
- "Not laid out" sections (e.g. attached documents) and the report's own toc/cover rows never block.

## Not ready
The button stays clickable but muted with a count badge. Its menu lists every missing item at once with
its reason; clicking a row opens that item (same as clicking it in the rail). No toasts.

## Files
`components/report/create-design/DesignDownloadButton.tsx` (new), `lib/designDownload.ts` + `.test.ts` (new),
`CreateDesignShell.tsx` (wiring), `hooks/useReportBuilder.ts` (shared `saveDownloadedFile`).

## Known / not done
- "Selected" = has a template (the AI art director's pick counts), same as the rail's green tick — not
  "a person reviewed it".
- File names get `_Draft` until sign-off; no DRAFT watermark inside the PDF (would need Centriton).
- `next build` not run (the dev server on :3000 shares `.next`); tsc + eslint clean.
