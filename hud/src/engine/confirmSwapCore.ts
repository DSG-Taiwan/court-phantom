/**
 * Court Phantom — confirmSwapCore
 *
 * Pure async function that owns the scratch-first, persist-then-apply logic.
 * Extracted from useMatchState so it can be unit-tested without React.
 *
 * Order of operations (contract §Repeat-confirm):
 *   1. Build a scratch MatchState from a frozen snapshot of the current live
 *      values and call scratch.confirmSwap(). Throws RevisionMismatchError
 *      immediately if the revision is stale — before any persistence work.
 *   2. Call persistFn with the scratch results. Any failure here propagates
 *      to the caller; the live MatchState is NOT touched. Memory and storage
 *      stay in agreement.
 *   3. Only after persistFn resolves: copy scratch state into the live ref
 *      via applyFromScratch. No revision check re-runs; the double-tap race
 *      is closed because the live revision advances exactly once.
 *
 * @param ms        The live MatchState instance (mutated only in step 3).
 * @param baseSnap  The immutable fixture snapshot used to construct scratch
 *                  (provides startingLineup, substitutionCap, targetSlot, etc.).
 * @param expectedRevision  Revision the caller believes is current.
 * @param incoming  Player ID entering the target slot.
 * @param persistFn Async function that writes the new state to storage.
 *                  Receives the values computed by scratch. Must throw on failure.
 */

import { MatchState } from "./matchState";
import type { MatchSnapshot, Slot, SubHistoryEntry, ConfirmSwapResult } from "./types";
import type { ConfirmSwapWriteParams } from "./db";

export async function confirmSwapCore(
  ms: MatchState,
  baseSnap: MatchSnapshot,
  expectedRevision: string,
  incoming: string,
  persistFn: (params: ConfirmSwapWriteParams) => Promise<void>,
  /** Slot the incoming player enters. Defaults to the match target slot. */
  slot: Slot = ms.targetSlot,
): Promise<ConfirmSwapResult> {
  const outgoing = ms.lineup[slot];
  const swap = { slot, outgoing, incoming };

  // Step 1 — scratch
  const scratch = new MatchState({
    ...baseSnap,
    revision: ms.revision,
    lineup: { ...ms.lineup } as typeof baseSnap.lineup,
    substitutionCount: ms.substitutionCount,
    history: [...ms.history] as readonly SubHistoryEntry[],
  });
  const result = scratch.confirmSwap({ expected_revision: expectedRevision, swap });

  // Step 2 — persist (throws on failure; live state untouched)
  await persistFn({
    expected_revision: expectedRevision,
    new_revision: result.revision,
    lineup: { ...scratch.lineup } as Record<Slot, string>,
    substitutionCount: scratch.substitutionCount,
    history: [...scratch.history] as SubHistoryEntry[],
  });

  // Step 3 — apply to live (only on successful persist)
  ms.applyFromScratch(scratch);

  return result;
}
