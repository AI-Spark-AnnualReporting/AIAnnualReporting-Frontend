# Ask before adding someone to a thread (was BUG-03)

**Date:** 2026-12-28
**Status:** Built, not committed. Checked in Chrome as Spark in both apps.
**Repos:** AIAnnualReporting-Frontend, Centrion_Frontend
**Backend / database:** no change

## Decision
Someone added to a thread, new or coming back, can read the whole conversation.
That is correct, not a bug (user, 2026-12-28). The person adding them is told first.

## What changed
"+ Add people" no longer adds straight away. It shows: "**Name** will be able to
read the whole conversation, including everything said before they were added."
with Cancel and Add. Same box style as removing someone; only one shows at a time.

- `AIAnnualReporting-Frontend/components/communication/review/ReviewThreadModal.tsx`
- `Centrion_Frontend/src/components/communications/ThreadViewModal.tsx`

Adding someone with an @mention already had its own message. It did not change.

## Checked
In both apps: the message shows before anything happens, Cancel adds nobody, and
Add brings the person back.
