# Threads show which reporting cycle they belong to (BUG-06)

**Date:** 2026-12-28
**Status:** Built and checked in Chrome and Mailpit 2026-12-28 in both apps. Committed, not pushed.
**Repos:** Centriton (main change), AIAnnualReporting-Frontend and Centrion_Frontend
**Database:** no change

## The problem
Share the strategy questions from "Test v1" and from "QA Share 1", and the Hub
shows "Kickoff Questionnaire" twice. The list, the thread window, the bell and
the email never name the cycle.

## After the fix

| Where | Now | After |
|---|---|---|
| Thread list | testing_qa · Owner: spark | testing_qa · **Test v1** · Owner: spark |
| Thread window, under the title | testing_qa · Private thread | testing_qa · **Test v1** · Private thread |
| Bell | Kickoff Questionnaire | Kickoff Questionnaire **· Test v1** |
| Bell, when added | spark added you to Kickoff Questionnaire | spark added you to Kickoff Questionnaire **· Test v1** |
| Email subject | spark shared Kickoff Questionnaire with you | spark shared Kickoff Questionnaire **· Test v1** with you |

Company users see the cycle too. They already don't see the company name, because
it is always their own.

## How it works
Each share thread already stores its page's link, for example
`/pm/cycles/{cycle id}/kickoff`. Centriton takes the cycle id from it and looks up
the name whenever threads are read. So:
- threads that already exist get their cycle name too;
- renaming a cycle updates the threads (bell rows and emails already sent keep
  the old name);
- a deleted cycle shows no name, as today.

The cycle is only named when it belongs to the thread's own company.

## Steps

### Step 1. Centriton, `routes/communication_routes.py` and `share_emails.py`
- `_cycle_names(threads)`: thread id to cycle name. One query for the whole list,
  not one per thread. Department links that hold only a session id
  (`/hod/sessions/{id}`) find their cycle through `department_sessions`, with one
  more query only when there are any.
- `GET /communications/threads` and `GET /communications/threads/{id}/messages`
  return a new field `cycle_name` (null on threads that aren't about a shared
  page). Nothing else in the answers changes.
- The name used in notifications and in the share email includes the cycle.

### Step 2. Annual Reporting
`lib/api/communications.ts`, `CommunicationHub.tsx`, `ReviewThreadModal.tsx`,
`components/layout/notifications.tsx`: show `cycle_name` as in the table.

### Step 3. Centriyon
`src/lib/api.ts`, `CommunicationHubPage.tsx`, `ThreadViewModal.tsx`,
`NotificationBell.tsx`: the same.

The page's own title stays as it is, so the button still says "View Batch 1".

### Step 4. Automatic tests, failing first
- Centriton: list and detail return the right cycle; two threads of two cycles
  differ; another company's cycle is never named; deleted cycle and normal thread
  give null; a department link works; the list makes one cycle query for many
  threads; notifications and email name the cycle.
- Centriyon: list, window and bell show it; a normal thread is unchanged.
- Type check and lint in both frontends; existing thread, bell and email tests.

### Step 5. Check in Chrome
As Spark in both apps: the "Kickoff Questionnaire" threads of different cycles can
be told apart in the list, the window and the bell. As the test PM: the cycle
shows. One share to a QA account to see the email in Mailpit. The test PM sign-in
replaces Spark's login in Annual Reporting; tell the user before and restore it.

### Step 6. Documents
Centriton Postman (`cycle_name` in the two answers), this plan, the Excel report,
`notes/Current Status.md`, `notes/Features/Share with Internal Members.md`.

## Limits
- The same page of the same cycle shared twice still has the same name twice. The
  people, time and last message tell them apart.
- Two cycles with the same name in one company still look the same (6 such names
  on dev).

## Going live
Centriton first, then the frontends. In any other order nothing breaks: the cycle
just doesn't show until both sides are live.
