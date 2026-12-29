# Tell people when they are added to a thread (BUG-04)

**Date:** 2026-12-28
**Status:** Done, committed, not pushed. Centriyon's bell checked signed in as Usama 2026-12-29: shown once, opens the thread, stays read. 425 Centriton tests pass. Bell checked in Chrome as a PM. The email was checked with corrected mail settings in a one-off run (caught by Mailpit), because the backend's `.env` has email off. Since then the user corrected `.env`, and a real add from the app reached Mailpit.
**Repos:** Centriton (main change), AIAnnualReporting-Frontend and Centrion_Frontend (bells)
**Database:** no change, no migration

## The problem

"+ Add people" puts someone in a thread but does not tell them. They get no
bell notification in Centriyon and no email.

In Annual Reporting the bell builds its own list from unread messages:

| Who is added | Annual Reporting bell today |
|---|---|
| New person, thread has messages | Shows "3 new messages", but not that they were added |
| Person coming back, nothing new since they last read | Shows nothing |

## After the fix

Spark adds QA Share PM to the "Batch 1" thread. The PM gets:

- **Bell, both apps:** "spark added you to Batch 1". Clicking it opens the thread.
- **Email, shared pages only:** the same email as a new share, "spark shared
  Batch 1 with you", with an Open thread button.

Threads that are not about a shared page get the bell only, because starting
one of those sends no email today either.

## Rules

- Only people who really join are told. Adding someone already in the thread
  tells nobody, so a double click sends nothing twice.
- The person adding is never told. Others in the thread are not told either:
  they see the "added ..." line in the thread, as today.
- Someone removed and added back is told again.
- A failed email or bell never stops the person from being added.
- Adding someone by typing @name already sends a bell ("mentioned you in ...").
  That does not change, so they are not told twice.

## Why both repos

Annual Reporting's bell skips every notification that links to a thread,
because it already shows unread messages itself. A change in Centriton alone
would not reach a PM coming back to a quiet thread. So the new notification
carries a label (`related_type = "comm_thread_added"`, `related_id` = the thread),
and Annual Reporting shows the ones with that label.

## Steps

### Step 1. Centriton: `routes/communication_routes.py`
- `_announce_new_members` returns the people who actually joined.
- `_notify_user` accepts the label and passes it to `notifications.notify_user`,
  which already supports it.
- New small `_notify_added(...)`: one bell notification per person who joined.
  A shared page's link names the company, as other share links do.
- `add_members`: call it, and for a shared page send the existing share email in
  the background (`send_share_emails`, unchanged, with no message text).

### Step 2. Annual Reporting: `components/layout/notifications.tsx`
- Show notifications with the new label. Clicking marks it and the thread as
  read, and opens the thread in the person's own Hub (PM, HOD, department, Spark).
- While it is unread, hide that thread's "new messages" card, so the same
  thread is not listed twice.

### Step 3. Centriyon frontend
Changed after all (approved 2026-12-28). `src/components/layout/NotificationBell.tsx`
hid the notification: `withoutListedShares` dropped it, and with no company open
only threads were listed. It now shows "added you" in both cases, once per thread.
Tests: `src/test/notification-bell-scope.test.tsx`.

### Step 4. Automatic tests
Centriton, `tests/test_communication_routes.py`, failing first:
- the person added gets one bell row with the right text, link and label
- the person adding and people already in the thread get none
- adding someone already in the thread sends no bell and no email
- someone added back is told again
- a shared page sends one email to only the new person; another private thread
  sends none
- a refused add (not the creator, wrong company) sends nothing

Frontend: type check and lint.

### Step 5. Check in Chrome (QA accounts and QA threads only)
1. Remove QA Share PM, add them back with nothing new written. In Annual
   Reporting their bell shows "spark added you to Batch 1", once, and it opens
   the thread.
2. Mark it read, reload: it stays read.
3. Add a Spark test person ("Usama") and check the backend reports the email as
   sent. The user checks the inbox and, signed in as Usama, the Centriyon bell.
   QA accounts use @example.com, so their emails can't be read.

The test PM sign-in replaces Spark's login in Annual Reporting. Tell the user
before, and sign Spark back in after.

### Step 6. Documents
- Postman: add "Add people" to Centriton's
  `postman/communication-share.postman_collection.json`, saying who is told.
- Excel report: BUG-04 to "Fixed" after step 5 passes, and correct its text: the
  Annual Reporting bell did show unread messages to a new person.
- This plan, `notes/Current Status.md` and
  `notes/Features/Share with Internal Members.md`.

## Not included
- Telling someone they were removed.
- An email for people added by @name. They get the bell, as today.
- The bell updating by itself without a reload or reopening it.

## Going live
Deploy Centriton and both frontends in any order. Each bell shows the new
notification once its own frontend and Centriton are live. Nothing is committed or pushed
unless the user asks.
