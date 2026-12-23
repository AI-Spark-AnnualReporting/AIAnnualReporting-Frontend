# W10: say what "Continue" does before the click
**Date:** 2026-12-23
**Status:** Approved and built 2026-12-23. Committed and pushed, not merged.
**Repo:** AIAnnualReporting-Frontend, branch `fix/button-labels`

## What happens today
- **Headings page** (`outline/page.tsx`): "Continue" writes a draft with AI if there is none, or if a heading was renamed during this visit. Otherwise it only opens the draft.
- **Questions page** (`sessions/[id]/page.tsx`): "Continue" never writes a draft. It opens the Headings page, which builds the headings with AI if there are none yet.

## New labels
| Page | Situation | Label |
|---|---|---|
| Headings | No draft | Generate draft |
| Headings | Draft exists, nothing renamed | Open draft |
| Headings | Draft exists, a heading was renamed | Rebuild draft |
| Questions | No headings yet, session still editable | Build headings |
| Questions | Headings exist, or session is locked | Open headings |

## Steps
1. `lib/session.ts`: add `draftAction(draftExists, outlineEdited)`, which returns `"generate"`, `"open"` or `"rebuild"`.
2. `outline/page.tsx`: keep "a heading was renamed" in state as well as the ref, so the label updates. The label and the click both use `draftAction`.
3. `outline/page.tsx`: if the user clicks "Open draft" while a rename is still saving, save it, stay on the page and show "Rebuild draft". A button that says "Open" must never rewrite the draft.
4. `sessions/[id]/page.tsx`: use the two "headings" labels, based on `content_outline`, which the backend already returns with the session (add it to the `Session` type). Clicking does the same as today.
5. Add `lib/session.test.ts` for the three draft cases. Run type check, lint, build and lib tests.
6. Update the F10 plan, `Features/Button Labels.md` and `Current Status.md`.

## Not included
- Rename a heading, leave the page and come back: the page forgets the rename, so it opens the old draft. The label will be honest ("Open draft"), but the draft keeps the old heading. The backend saves `outline_edited_at`; a full fix needs it returned with the session.
- Rebuild replaces manual draft edits without asking. A confirm step would be a behaviour change.
- No database, endpoint or backend change.

## Result (2026-12-23)
- Type check and build pass, all 27 lib test files pass, no new lint warnings.
- Not checked in a browser. The "rename still saving" case has no automated test.
