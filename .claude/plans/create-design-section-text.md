# Create Design — show the section's text when no template is chosen, and click to unselect

**Date:** 2026-12-10 · **Status:** BUILT + checked, NOT committed (user said: plan, then build without asking) · **Branch:** `design-December`
(AIAnnualReporting-Frontend, cut from `pre-staging`; the same name as the backend branch)

## tldr
- Today, a section with no template shows a near-empty dashed card ("Plain layout" / "No landscape template yet").
  In portrait, when nothing is picked, the screen instead draws the AI's *recommended* template, a page the export
  never prints (the export uses the pick only).
- New: when nothing is chosen (and no card is being looked at), the right side shows the **section's own text**:
  headings, paragraphs, key figures, quotes, tables and people, so the PM sees what needs designing.
- New: clicking the card that is **on screen** takes it off. If it is the **chosen** one (green tick), the choice is
  cleared (saved) and the text comes back, with an Undo in the toast. If it was only being looked at, the
  screen goes back to the chosen template, or to the text.
- Frontend only. The backend already accepts `template_key: null` ("clears the choice", `create_design_service.set_template`).

## Tasks
1. [x] New `lib/sectionText.ts`: pure helpers: what a card click does (`cardClickAction`), whether a section has
       any text, and the one-line content summary. Plus `lib/sectionText.test.ts` (node, no framework, like the others).
2. [x] New `components/report/create-design/SectionTextView.tsx`: the read-only text view.
3. [x] `PageRenderPanel.tsx`: draw `SectionTextView` instead of `PlainLayoutCard` / `NoLandscapePickCard`.
       The notice those cards gave ("prints in the plain layout…") moves into the text view's header, so no
       information is lost.
4. [x] `CreateDesignShell.tsx`:
       - `templateToShow` (portrait): drop the "else the recommendation" fallback, so no pick → text.
       - Card click goes through `cardClickAction`: preview / stop previewing / unselect (save `null`, toast + Undo).
5. [x] `TemplateCardGrid.tsx`: a tooltip on the card on screen ("Click again to unselect" / "…to go back") so the
       toggle can be discovered.
6. [x] `hooks/useDesignPrewarm.ts`: portrait pre-draws the pick only (not the recommendation), because an unpicked page
       now shows text, so drawing the recommended page in the background would spend a render nobody sees.
7. [x] Checks: node lib tests, `tsc -p` (compare against the known baseline), eslint on touched files, screenshots
       (normal + narrow), Arabic text.
8. [x] Notes: feature note, Current Status.

## Behaviour, case by case
| State | Before | After |
|---|---|---|
| Portrait, art director auto-picked (normal first visit) | the picked template | same (it IS a pick) |
| Portrait, no pick, has a recommendation | recommended template drawn (export prints plain) | the section's text |
| Portrait, no pick, no recommendation | "Plain layout" dashed card | the section's text |
| Landscape / 16:9, no landscape pick | "No landscape template yet" card | the section's text (same notice in its header) |
| Click a card that is not on screen | show it | same |
| Click the card on screen, it is the chosen one | nothing | unselect (saved), text shows, toast with Undo |
| Click the card on screen, it is only being looked at | nothing | stop looking: chosen template, or the text |
| Section with no text at all | dashed card | "This section has no text to design yet." |

## Ripple effect
- **Export / preview-all / download gaps:** unchanged; they read the saved pick. Unselecting a section makes it
  a "plain page" again, so the Download button lists it as missing, which is correct.
- **Counts in the header** ("N of M sections have a design"): recounted from the patched cache (`patchSection`), as
  for any pick. `units_reviewed` is not recounted (it wasn't before either).
- **Custom template:** unselecting it only clears the pick; the custom layout itself stays saved and its card stays.
- **"Use for all" (landscape):** unchanged.
- **Auto-picked portrait sections:** after an unselect, the backend drops `template_auto`, so the "laid out for you"
  line disappears. Correct, because nothing is laid out any more.
- **Prewarm:** fewer background renders (unpicked portrait sections are no longer drawn).
- **Example:** Chairman's Statement, landscape, never picked → the PM now sees the letter's paragraphs and the
  quote instead of an empty dashed box; picks "Statement", a tick appears; clicks "Statement" again → the tick goes,
  the text is back, toast "Template unselected · Undo".

## Not handled (said plainly)
- Markdown-like marks inside the extracted text (e.g. `**`) are shown as written; the extraction normally strips them.
- Two tabs open on the same cycle: last save wins (existing behaviour).

## Result (2026-12-10)
- Built as planned. One refinement: only the card ON SCREEN toggles off. Clicking the chosen card while another card
  is being looked at shows the chosen one again (no unselect), so comparing templates never clears a choice by
  accident. A second click then unselects it.
- Checks: `node lib/sectionText.test.ts` passes (toggle rules, blank/missing content, plurals, Arabic). Other lib tests:
  22 pass; 3 (`conceptMessages`, `shareDrift`, `validation-fixes`) cannot run under plain node because they import
  without `.ts`; that was already the case and they are unrelated. `tsc --noEmit -p tsconfig.json`: 0 errors. eslint on
  every touched file: clean.
- Looked at it: a throwaway page (deleted) on the running dev server, with English portrait, Arabic landscape (each
  paragraph runs its own direction, an English line inside stays left-to-right) and an empty section; the
  toggle was clicked through with Playwright (preview → use → compare → unselect → text back). No overflow at 1024px.
- Not done: a click-through on a real cycle (needs your login); the Undo toast was not clicked in the real screen.
- Note 8 (notes) done: `notes/Features/Create Design Section Text.md`, Current Status.
