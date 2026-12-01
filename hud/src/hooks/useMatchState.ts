/**
 * Court Phantom — useMatchState hook.
 *
 * Owns the single MatchState instance. Exposes:
 *   - snapshot: read-only view of current state
 *   - resultSet: Hold + eligibility results (re-computed on each state change)
 *   - confirmedSwap: the most recently confirmed swap result, or null
 *   - confirmSwap(req): apply a swap atomically; throws RevisionMismatchError on stale
 *
 * Contract: preview reads snapshot and resultSet but NEVER calls confirmSwap.
 * State is in-memory for this pass; IndexedDB belongs to the offline lane.
 */

import { useState, useMemo, useCallback } from "react";
import { MatchState, buildResultSet } from "../engine/matchState";
import type { ConfirmSwapResult, ResultSetEntry } from "../engine/types";
import {
  FIXTURE_SNAPSHOT,
  BENCH_CANDIDATES,
} from "../engine/fixture";

export interface MatchStateHook {
  /** Current lineup and counts — read-only snapshot. */
  snapshot: {
    revision: string;
    lineup: Record<number, string>;
    substitutionCount: number;
    substitutionCap: number;
    targetSlot: number;
  };
  /** Hold + per-candidate eligibility — derived, never stale. */
  resultSet: ResultSetEntry[];
  /** Most recently confirmed swap result, null if none yet. */
  confirmedSwap: ConfirmSwapResult | null;
  /** Call to atomically apply a swap. Throws RevisionMismatchError on stale revision. */
  confirmSwap: (expectedRevision: string, incoming: string) => ConfirmSwapResult;
}

export function useMatchState(): MatchStateHook {
  // The MatchState instance lives in a ref-like state; we re-render by updating
  // a counter whenever the state mutates.
  const [stateVersion, setStateVersion] = useState(0);
  const [matchState] = useState(() => new MatchState(FIXTURE_SNAPSHOT));
  const [confirmedSwap, setConfirmedSwap] = useState<ConfirmSwapResult | null>(null);

  const snapshot = useMemo(() => ({
    revision: matchState.revision,
    lineup: { ...matchState.lineup } as Record<number, string>,
    substitutionCount: matchState.substitutionCount,
    substitutionCap: matchState.substitutionCap,
    targetSlot: matchState.targetSlot,
  }), [stateVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultSet = useMemo<ResultSetEntry[]>(
    () => buildResultSet(matchState, BENCH_CANDIDATES),
    [stateVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const confirmSwap = useCallback(
    (expectedRevision: string, incoming: string): ConfirmSwapResult => {
      const outgoing = matchState.lineup[matchState.targetSlot as 1 | 2 | 3 | 4 | 5 | 6];
      const result = matchState.confirmSwap({
        expected_revision: expectedRevision,
        swap: { slot: matchState.targetSlot, outgoing, incoming },
      });
      setConfirmedSwap(result);
      setStateVersion((v) => v + 1);
      return result;
    },
    [matchState]
  );

  return { snapshot, resultSet, confirmedSwap, confirmSwap };
}
