# An open thread shows new messages by itself (BUG-05), and opens at the newest (BUG-10)

**Date:** 2026-12-28
**Status:** Built and checked in Chrome 2026-12-28 in both apps. Committed (`36d7431`, `90b0439`), not pushed.
**Repos:** AIAnnualReporting-Frontend and Centrion_Frontend
**Backend / database:** no change

## The problem

You and a PM both have the "Batch 1" thread open. You write "Please check
page 3". The PM sees nothing until they refresh or reopen the thread. The window
loads the messages once, when it opens.

## After the fix

While a thread is open, the app asks for new messages every 10 seconds and adds
them. The PM sees "Please check page 3" within about 10 seconds.

- Text someone is typing, a chosen file and picked @names are never touched.
- Someone at the bottom of the thread stays at the bottom, so the reply box does
  not jump away. Someone reading older messages is not moved: they get a small
  "New messages" button instead.
- Files, comments on questions, and "added / removed" lines arrive the same way.
- People added or removed show in the strip. If you are removed while the thread
  is open, it becomes read-only by itself.
- New messages seen in the open thread count as read, so the bell does not list
  them again.

## Rules

- Only while the thread is open and the browser tab is in view. Coming back to
  the tab checks at once.
- The next check starts 10 seconds after the last one finished, so slow answers
  never pile up.
- A failed check changes nothing on screen. The next one tries again.
- New messages are added to the ones shown, matched by id. A message you just
  sent can't vanish or show twice because an older answer arrives late.

## Why every 10 seconds and not instantly

Instant delivery needs a permanent connection to the server, which neither app
has. Checking uses the request that exists today. Each check runs several
database queries, so 10 seconds is a fair balance. It is one number per app and
easy to change.

## Steps

### Step 1. Annual Reporting
- New `lib/threadMessages.ts`: `mergeMessages(shown, latest)` returns the
  messages with new ones added in time order, or the same list if none are new.
- New `hooks/useThreadUpdates.ts`: runs the check on the rules above.
- `components/communication/review/ReviewThreadModal.tsx`: use both, mark as read
  when someone else's message arrives, and add the "New messages" button.

### Step 2. Centriyon
The same in `src/components/communications/ThreadViewModal.tsx`, with
`mergeMessages` in its `helpers.ts` and a hook of the same name. The two apps
share no code, so each has its own small copy.

### Step 3. Automatic tests, failing first
- `mergeMessages`: adds new ones in order, keeps a just-sent message, no doubles,
  same list when nothing is new.
- Centriyon window: a new message appears without reopening; typed text stays; no
  checks while the tab is hidden or after closing; a failed check changes nothing.
- Type check, lint, and the existing thread and bell tests in both apps.

### Step 4. Check in Chrome (QA accounts and the QA "Batch 1" thread only)
1. The test PM keeps the thread open in Annual Reporting, with half a reply
   typed. Spark sends a message and a file from Centriyon. Both appear, and the
   typed text is still there.
2. The other way round, with Spark's Centriyon window open.
3. Spark removes the PM while their thread is open: it becomes read-only. Spark
   adds them back after.

Both sides are open at once, in two tabs. The test PM sign-in replaces Spark's
login in Annual Reporting. Tell the user before, and sign Spark back in after.

### Step 5. Documents
- Excel report: BUG-05 to "Fixed" only after step 4 passes.
- This plan, `notes/Current Status.md` and
  `notes/Features/Share with Internal Members.md`.
- No endpoint changes, so Postman stays as it is.

## Added while building (approved 2026-12-28)
- **BUG-10:** the thread opens at the newest message with the reply box in view.
  Right after sharing it opens at the top, so the "shared" message is seen.
- **View moved to the bottom bar.** The card at the top scrolled out of sight. It
  is now a "View {page name}" button beside "Send externally" (Annual Reporting
  has no "Send externally"). `SharedPageCard` became `SharedPageButton`.
- Scrolling lives in `useThreadScroll`, in the same file as `useThreadUpdates`.
- Tests: Centriyon `src/test/thread-live-updates.test.tsx` and
  `share-thread.test.tsx`; Annual Reporting `lib/threadMessages.test.ts`.

## Not included
- The thread list and the bell keep their own timing.
- "Someone is typing" and "seen by".
- Instant delivery.

## Going live
Either frontend can go first. Nothing is committed or pushed unless the user asks.

## Fixed later (2026-12-28)
Adding or removing someone from the top of a thread made the window jump to the
bottom. The person's own "added / removed" line now leaves the window where it is.
