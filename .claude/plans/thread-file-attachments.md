# Files in threads work in Annual Reporting (BUG-02)

**Date:** 2026-12-28
**Status:** Built 2026-12-28, not committed. 320 Centriton tests and the frontend checks pass. Checked in Chrome as Spark in both apps and as a PM.
**Repos:** AIAnnualReporting-Frontend (main change), Centriton (two small fixes)
**Database:** no change, no migration

## The problem

Spark attaches `budget.pdf` to a thread in Centriyon. The PM opens the same
thread in Annual Reporting and sees only the text "spark attached budget.pdf."
There is no file to open, and no button to send one back.

## Why it happens

Centriton already sends the file's name, size and download link with the
message (`GET /communications/threads/{id}/messages`), and any current member
of the thread may upload (`POST /communications/threads/{id}/attachments`).
The Annual Reporting thread window ignores the file and has no upload button.

## After the fix

| In Annual Reporting | Now | After |
|---|---|---|
| Spark's file | Text only | Card with name, size and Download |
| Send a file | Not possible | "Attach" button next to Send |
| File and message together | Not possible | File is posted first, then the message (same as Centriyon) |
| Removed from the thread | Read only | Still read only: no Attach button, and only files sent before removal |

Allowed files are the server's own rules: PDF, XLSX, CSV, DOCX, TXT, up to 50 MB.

## What it affects

- The thread window is shared by every Annual Reporting thread, so files also
  start working in report threads, not only in "Share with Internal Members".
- Old attachments show as cards too. Nothing needs to be sent again.
- Messages, mentions, comments and the shared page view do not change.
- Attaching a file already notifies the thread's people. That stays as it is.

## Risks found while reading the code

1. **Links expire after 1 hour.** A thread left open longer would have a dead
   Download button. So Download asks for a fresh link on each click.
2. **Arabic file names will probably fail.** Centriton puts the original name in
   the storage path, and Supabase Storage is known to refuse non-English
   letters there. Confirmed 2026-12-28: the upload failed. The file's record is
   also saved before the upload, so a failed upload leaves an empty record.
3. **A removed person can still get newer files.** The messages stop at the
   moment of removal, but `GET /threads/{id}/attachments` returns every file,
   with working links. No Annual Reporting screen calls it, but a direct request would work.

## Steps

### Step 1. Centriton: `routes/communication_routes.py`
- Upload one small file with an Arabic name on dev, in a QA test thread, to
  confirm risk 2. If it works, leave the path alone and skip the next line.
- Store the file as `{document_id}.{extension}`. The original name stays in the
  `documents` record, so people still see it. Old files keep their saved paths.
- The file is uploaded before its record is written, so a failed upload leaves
  no record and no message, and returns a clear error (502).
- `list_thread_attachments`: for a removed person, leave out files added after
  their removal.

### Step 2. Annual Reporting: API and helpers
- `lib/api/communications.ts`: add `ThreadAttachment`, the `"attachment"` message
  kind, and `uploadAttachment(threadId, file, companyId)`. It uses the app's
  existing upload settings (2 minute timeout; the normal one is 30 seconds).
- New `lib/threadFiles.ts`: allowed types, `fileProblem(file)` (wrong type,
  empty or too big, in plain words) and `downloadLink(url, filename)` (saves the
  file under its original name).

### Step 3. Annual Reporting: the thread window
- New `components/communication/review/AttachmentCard.tsx`: name, size,
  Download. Shows "File no longer available" when there is no link.
- `ReviewThreadModal.tsx`: show the card for messages with a file. Add the
  Attach button, and the chosen file's name with a remove (x) button.
- Send works with a file, a message, or both. If the file is sent but the
  message fails, the text stays in the box and the file is not sent twice.

### Step 4. Automatic tests
- Centriton (`tests/test_communication_routes.py`): Arabic name; storage failure
  leaves no record and no message; a removed person cannot upload or list newer
  files; a non-member of a private thread gets 404 on both. The existing test
  that checks the old storage path is updated only if the path changes.
- Frontend: new `lib/threadFiles.test.ts`, plus type check and lint.
- New tests must fail before the fix where they cover a bug.

### Step 5. Check in Chrome (QA test accounts and QA threads only)
1. Spark attaches a file in Centriyon; the PM downloads it in Annual Reporting
   and the contents match.
2. The PM attaches a file with a message; Spark sees both in Centriyon.
3. An Arabic file name, a wrong file type and an empty file.
4. Spark opens the same thread in Annual Reporting.
5. A removed member sees older files only and has no Attach button.

The test PM sign-in replaces Spark's login in Annual Reporting in the same
browser. Tell the user before, and sign Spark back in after.

### Step 6. Documents
- Postman: add the two attachment requests to Centriton's
  `postman/communication-share.postman_collection.json`.
- Excel report: BUG-02 to "Fixed" only after step 5 passes.
- This plan, `notes/Current Status.md` and
  `notes/Features/Share with Internal Members.md`.

## Not included
- Previewing a file inside Annual Reporting. It downloads instead.
- Several files in one message. Centriyon also sends one at a time.
- Deleting a sent file. Neither app has this.
- The 1 hour link limit in Centriyon's own window.

## Going live
No migration. Deploy Centriton first, then the frontend. Nothing is committed or
pushed unless the user asks.
