# Button colours: use Centriyon purple (K1–K13)
**Date:** 2026-12-23
**Status:** Approved and built 2026-12-23. Not committed.
**Repo:** both frontends, branch `fix/button-labels` (user asked for no separate branch)

## Purple
`#4040C8` (hover: the existing darker brand purple). Today AnnualReporting mixes blue, indigo and purple.

## Steps: AnnualReporting
1. `app/globals.css`: set `primary` and its focus ring to `#4040C8`. Default buttons turn purple (K2, K5, K6, K9 and half of K1).
2. `app/globals.css`: set `indigo-600` to `#4040C8` and `indigo-700` to the darker brand purple. Hard-coded indigo buttons turn purple (K3, K4, K7 and the other half of K1). Replace the old comment that says why this was not done.
3. K8, department questions page: "Review & Submit" turns from green to purple. Its text changes in `fix/stage-labels`, not here.
4. K9, validator run page: "Validate again" is the purple button, "Back" becomes a white outline button.

## Steps: Centriyon
5. K10, `src/index.css`: `--primary` goes from `#4545C4` to exactly `#4040C8`.
6. K11, `StakeholdersPage.tsx`: Copy is purple.
7. K9, `AnnualReportValidatorPage.tsx`: same swap as step 4.
8. K12, `SparkLicenseKeyPage.tsx`: "Copy key" is purple, "Done" is white.
9. K13, `BoardReportPage.tsx`: "Go to Review" is purple, "Got it" is white.

## Checks
Type check, lint, build and tests in both repos. Compare before and after screenshots of the main pages. Check for merge conflicts with `fix/stage-labels`.

## Also changes
Links, icons, spinners, checkboxes, tabs, avatars and the sidebar's selected item in AnnualReporting use the same two colours, so they turn purple too.

## Stays the same
Green approve buttons, red delete buttons, amber warnings, light blue and light indigo badges. No click, text, endpoint or database changes.

## Result (2026-12-23)
- All 13 items changed. Hover purple is `#3333A8`, the same as Centriyon's `.bp:hover`.
- AnnualReporting: type check, build and 27 of 27 lib test files pass.
- Centriyon: build passes, 2,012 tests pass. The 2 failures (`upload-reports`, `spark-license-key-page`) also fail on clean `pre-staging`.
- No new lint warnings and no new conflicts with `fix/stage-labels`.
- Only the AnnualReporting login page was compared in a browser. Pages behind login still need a look.
