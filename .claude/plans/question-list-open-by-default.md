# Question list open by default
**Date:** 2026-12-23
**Status:** Built 2026-12-23 on `fix/question-list-open`. Checked in a browser.
**Repo:** AIAnnualReporting-Frontend

The department user's answer screen hides its question list until the list button is clicked. It should be open every time the screen opens.

## Steps
1. New branch `fix/question-list-open` from `pre-staging`.
2. `app/(protected)/department/sessions/[id]/page.tsx:168`: `sidebarOpen` starts as `true`. The list button still hides and shows it. The choice is not remembered.
3. Type check, lint, and a browser check: open on load, hide and show, Overview, refresh, a narrow window.
4. Notes: feature note and `Current Status.md`.

## Impact
- Only this screen. No backend, database or endpoint change.
- The answer area is 224px narrower on load (256px on very wide screens).
- Overview uses the full width and does not show the list.
