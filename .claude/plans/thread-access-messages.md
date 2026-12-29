# Clear messages when someone has no access (BUG-07, BUG-08, BUG-09)

**Date:** 2026-12-28
**Status:** Built and checked in Chrome 2026-12-28 in both apps. Not committed.
**Repos:** AIAnnualReporting-Frontend and Centrion_Frontend
**Backend / database / endpoints:** no change. Who has access does not change.

| Bug | Before | After |
|---|---|---|
| 07, remove warning | "X will lose access to this conversation" | "X can still read the older messages, but won't get new ones and can't reply or view the page." (no "view the page" in threads without one) |
| 08, View after removal | "This page couldn't be opened" + Try again | "You no longer have access to this page." |
| 09, link to a thread you're not in | A pop-up gone after 5 seconds, "no longer available" | The window stays open: "You don't have access to this conversation, or it no longer exists." |

- The server gives the same answer for "not yours" and "deleted", so it never
  tells an outsider that a thread exists. The BUG-09 message covers both.
- A failure that isn't about access keeps "Try again" / "Please try again".

**Files:** `ReviewThreadModal.tsx` / `ThreadViewModal.tsx`, `SharedPageWindow.tsx`
in both apps. **Tests:** Centriyon `src/test/thread-access-messages.test.tsx`.
