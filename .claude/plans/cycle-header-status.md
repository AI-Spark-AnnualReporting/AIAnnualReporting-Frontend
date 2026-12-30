# Cycle page header: kickoff as a status label

**Status:** Built 2026-12-30.
**Branch:** `feat/meeting-transcripts`

## Why
"Kickoff Submitted" was a disabled button: information that looked like an action. Spark can already
see every department's questions in View Departments, so View Questions was a second way to the same thing.

## Changes
- `PageHeader`: optional `status`, shown next to the title. Other pages look the same.
- `app/(protected)/pm/cycles/[id]/page.tsx`:
  - green "Kickoff submitted" label once questions are generated
  - the kickoff button shows only before that ("Submit Kickoff Brief" / "Resume Kickoff")
  - "View Questions" only for client PMs, who have no View Departments button
- Unchanged: refresh, all other buttons, and the questions page ("Generate questions" for a department
  added later opens it).

No endpoint or database change.
