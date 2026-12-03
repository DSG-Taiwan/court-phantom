/**
 * Court Phantom — useMatchState hook.
 *
 * Owns the single MatchState instance. On mount, hydrates from IndexedDB if a
 * persisted record exists (revision, lineup, substitutionCount, history); falls
 * back to the seeded FIXTURE_SNAPSHOT if nothing is stored yet.
 *
 * confirmSwap:
 *   Delegates to confirmSwapCore (see src/engine/confirmSwapCore.ts):
 *   1. Scratch-first validation — RevisionMismatchError thrown before any IDB work.
 *   2. persistConfirmSwap — IDB transaction; live state untouched on failure.
 *   3. applyFromScratch — live ref advanced only after IDB commits.
 *
 * Preview (selecting a candidate card) only updates local React state and never
 * calls confirmSwap — the MatchState and IndexedDB are both untouched.
 *
 * Contract refs:
 *   COURT-PHANTOM-CONTRACT-V1.md §Repeat-confirm
 *   contract-amendments.md — preview cannot change match state.
 */

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { MatchState, buildResultSet } from "../engine/matchState";
import { confirmSwapCore } from "../engine/confirmSwapCore";
import type { ConfirmSwapResult, ResultSetEntry } from "../engine/types";
import { FIXTURE_SNAPSHOT, BENCH_CANDIDATES } from "../engine/fixture";
import {
  loadPersistedMatch,
  persistConfirmSwap,
  persistSnapshot,
} from "../engine/db";

export type LoadStatus = "loading" | "ready" | "error";

export interface MatchStateHook {
  loadStatus: LoadStatus;
  snapshot: {
    revision: string;
    lineup: Record<number, string>;
    substitutionCount: number;
    substitutionCap: number;
    targetSlot: number;
  };
  resultSet: ResultSetEntry[];
  confirmedSwap: ConfirmSwapResult | null;
  /** Atomically confirm a swap. Throws RevisionMismatchError on stale revision. */
  confirmSwap: (expectedRevision: string, incoming: string) => Promise<ConfirmSwapResult>;
}

export function useMatchState(): MatchStateHook {
  // Version counter drives snapshot/resultSet memo recomputation.
  const [stateVersion, setStateVersion] = useState(0);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [confirmedSwap, setConfirmedSwap] = useState<ConfirmSwapResult | null>(null);

  // MatchState is mutable; use a ref so its identity never changes across renders.
  const matchStateRef = useRef<MatchState>(new MatchState(FIXTURE_SNAPSHOT));

  // ---------------------------------------------------------------------------
  // Hydrate from IndexedDB on mount
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    loadPersistedMatch()
      .then((persisted) => {
        if (cancelled) return;

        if (persisted) {
          // Reconstruct MatchState from persisted data.
          // Build a MatchSnapshot-compatible object using stored fields; fall back
          // to FIXTURE_SNAPSHOT for fields that never change (cap, startingLineup, etc.).
          const hydratedSnapshot = {
            ...FIXTURE_SNAPSHOT,
            revision: persisted.revision,
            lineup: persisted.lineup,
            substitutionCount: persisted.substitutionCount,
            history: persisted.history,
          };
          matchStateRef.current = new MatchState(hydratedSnapshot);
        } else {
          // First visit — seed the fixture into IndexedDB so offline reload works.
          persistSnapshot({
            revision: FIXTURE_SNAPSHOT.revision,
            lineup: { ...FIXTURE_SNAPSHOT.lineup } as Record<import("../engine/types").Slot, string>,
            substitutionCount: FIXTURE_SNAPSHOT.substitutionCount,
            history: [...FIXTURE_SNAPSHOT.history] as import("../engine/types").SubHistoryEntry[],
          }).catch(() => { /* non-fatal — in-memory still works */ });
        }

        setLoadStatus("ready");
        setStateVersion((v) => v + 1);
      })
      .catch(() => {
        if (!cancelled) {
          // IndexedDB unavailable (private browsing, etc.) — fall back gracefully.
          setLoadStatus("ready");
        }
      });

    return () => { cancelled = true; };
  }, []); // runs once

  // ---------------------------------------------------------------------------
  // Derived read-only snapshot — recomputed only when stateVersion changes
  // ---------------------------------------------------------------------------
  const snapshot = useMemo(() => {
    const ms = matchStateRef.current;
    return {
      revision: ms.revision,
      lineup: { ...ms.lineup } as Record<number, string>,
      substitutionCount: ms.substitutionCount,
      substitutionCap: ms.substitutionCap,
      targetSlot: ms.targetSlot,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateVersion]);

  const resultSet = useMemo<ResultSetEntry[]>(
    () => buildResultSet(matchStateRef.current, BENCH_CANDIDATES),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stateVersion]
  );

  // ---------------------------------------------------------------------------
  // confirmSwap — delegates to confirmSwapCore (scratch-first, persist, apply)
  // ---------------------------------------------------------------------------
  const confirmSwap = useCallback(
    async (expectedRevision: string, incoming: string): Promise<ConfirmSwapResult> => {
      const result = await confirmSwapCore(
        matchStateRef.current,
        FIXTURE_SNAPSHOT,
        expectedRevision,
        incoming,
        persistConfirmSwap,
      );
      setConfirmedSwap(result);
      setStateVersion((v) => v + 1);
      return result;
    },
    [] // matchStateRef.current is stable via ref
  );

  return { loadStatus, snapshot, resultSet, confirmedSwap, confirmSwap };
}
