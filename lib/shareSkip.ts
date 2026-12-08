/* ────────────────────────────────────────────────────────────────────────────
   Spark doing the questionnaire or the brief itself, without the client.

   Either/or: for each of these two gates Spark EITHER shares it with the
   client OR does it itself — never both. A gate Spark did is stored as an
   ordinary approved share with continued_without_client_at set, so every
   "is it approved?" check keeps working. Kept free of the API client so the
   rule can be checked with plain node (lib/shareSkip.test.ts).
──────────────────────────────────────────────────────────────────────────── */

import type { ShareRequest } from "@/lib/api/share"

/** True when Spark did the questionnaire or the brief itself. Such a gate is
 *  approved and can never be shared. Mirrors
 *  share_service.went_ahead_without_client on the backend. On the areas gate
 *  the same field means an early kickoff instead, so it never counts here. */
export function wentAheadWithoutClient(share?: ShareRequest | null): boolean {
  if (!share?.continued_without_client_at) return false
  return share.stage === "questionnaire" || share.stage === "brief"
}

/** Whether Spark may still choose to do this gate itself: only while it has
 *  never been shared. Once it has gone to the client, they answer it; once
 *  Spark has done it, there is nothing left to choose. */
export function canSkipClient(share?: ShareRequest | null): boolean {
  return !share
}
