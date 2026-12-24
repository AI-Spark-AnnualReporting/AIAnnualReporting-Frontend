# Draft Findings page: cleaner layout

**Date:** 2026-12-24
**Branch:** `feat/spark-departments-workspace` (frontend only)
**Mockup:** https://claude.ai/artifact/LKJDvHcNTP7x4H9EwMRUWx

UI only. Every feature stays; nothing is added. No endpoint or DB changes.

## Steps
1. `app/(protected)/pm/cycles/[id]/findings/page.tsx`
   - Pinned header (`WorkspaceTop`): back, title, one description line
     (cycle · what's left · Last analyzed …), one save status
     ("Saving…" / "All changes saved"), Analyze again, Open Report Builder.
   - The blue progress box moves into the header: "N of M done", bar,
     counts (open, corrected, removed, looks right), one line on what unlocks.
   - "Saving your changes…" shows once (the status), not in the button too.
   - All handled: the green banner, then the list (its Done group);
     the three count cards go (the header shows the same counts).
2. `components/report/DraftFindingsPanel.tsx`
   - Open findings first as white cards: kind pill, label, "n of N",
     detail / conflict summary, the sentence(s), actions in one row
     (Looks right, Edit, Remove sentence). Figures disagree: the two sides
     side by side, Edit on each, Looks right below.
   - Editing: card outlined, labelled text box, Cancel / Save.
   - Done findings folded under "Done · N" as short rows: status icon,
     sentence (struck if removed, "was:" if corrected), status + time, Undo.
   - No inner scroll box: the page scrolls under the pinned header.
   - Locked: same, without action buttons or Undo.
3. Checks: tsc, eslint on the two files.
4. Notes: feature note + Current Status.
