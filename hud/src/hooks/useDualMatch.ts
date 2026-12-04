/**
 * Court Phantom — useDualMatch hook.
 *
 * Owns the DualMatchState. Provides:
 *   homeSnap / awaySnap   — read-only team snapshots, re-derived on each commit
 *   openBenchPanel(side, slot) — computes eligibility panel; pure read
 *   previewSwap(side, pid, slot, outgoing) — scratch projection; pure read
 *   commitHomeSwap(pid) — scratch→IDB→applyFromScratch (contract §Repeat-confirm)
 *   commitAwaySwap(pid, slot, outgoing) — in-memory only; spends their sub
 *   resetAwayForReplay() — resets away to base without touching home or IDB
 *   restartDemo() — saves the original scenario to IDB, then resets both teams; throws (and
 *                   changes nothing) if the save fails
 *
 * Contract invariants:
 *   - Previewing never mutates either MatchState or IDB.
 *   - Committing home swap writes IDB before advancing live state.
 *   - Committing away swap only advances away MatchState (no IDB in v1).
 *   - Resetting away does not alter home count, history, or revision.
 */

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { DualMatchState } from "../engine/dualMatch";
import { confirmSwapCore } from "../engine/confirmSwapCore";
import { restartDemoCore } from "../engine/restartDemo";
import { persistConfirmSwap, loadPersistedMatch, persistSnapshot } from "../engine/db";
import {
  HOME_SNAPSHOT, HOME_BENCH_CANDIDATES,
  AWAY_SNAPSHOT, AWAY_BENCH_CANDIDATES,
} from "../engine/fixture2";
import type { Slot, PlayerId, ConfirmSwapResult } from "../engine/types";
import type { BenchPanel, BenchCandidate, PreviewResult, TeamSnapshot } from "../engine/dualMatch";

export type { BenchPanel, PreviewResult, TeamSnapshot };

export interface DualMatchHook {
  loadStatus: "loading" | "ready";
  homeSnap: TeamSnapshot;
  awaySnap: TeamSnapshot;
  confirmedHomeSwap: ConfirmSwapResult | null;

  /** Compute eligibility panel for a tapped slot on either team. Pure. */
  openBenchPanel: (side: "home" | "away", slot: Slot) => BenchPanel;

  /** Scratch projection — pure, never mutates state. */
  previewSwap: (side: "home" | "away", pid: PlayerId, slot: Slot, outgoing: PlayerId) => PreviewResult;

  /** Atomically confirm a home swap (IDB + live state). Throws on stale revision. */
  commitHomeSwap: (pid: PlayerId, slot: Slot) => Promise<ConfirmSwapResult>;

  /**
   * Commit an away swap in-memory only. Spends their sub.
   * Does NOT touch home state or IDB.
   */
  commitAwaySwap: (pid: PlayerId, slot: Slot, outgoing: PlayerId) => ConfirmSwapResult;

  /** Reset away to its base snapshot (replay). Home state unchanged. */
  resetAwayForReplay: () => void;
  /** Save the original scenario, then reset both teams. Rejects, with nothing changed, if the save fails. */
  restartDemo: () => Promise<void>;
}

// Bench candidate maps keyed by slot for quick lookup
function candidatesForSlot(
  candidates: BenchCandidate[],
  slot: Slot,
): BenchCandidate[] {
  return candidates.filter((c) => c.proposed_slot === slot);
}

export function useDualMatch(): DualMatchHook {
  const [version, setVersion] = useState(0);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready">("loading");
  const [confirmedHomeSwap, setConfirmedHomeSwap] = useState<ConfirmSwapResult | null>(null);

  const dualRef = useRef<DualMatchState>(
    new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT)
  );

  // ---------------------------------------------------------------------------
  // Hydrate home from IDB on mount (away is simulation-only, no persistence)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    loadPersistedMatch()
      .then((persisted) => {
        if (cancelled) return;
        if (persisted) {
          // Re-seed the dual state with persisted home values
          const dual = new DualMatchState(
            {
              ...HOME_SNAPSHOT,
              revision: persisted.revision,
              lineup: persisted.lineup,
              substitutionCount: persisted.substitutionCount,
              history: persisted.history,
            },
            AWAY_SNAPSHOT,
          );
          dualRef.current = dual;
        } else {
          persistSnapshot({
            revision: HOME_SNAPSHOT.revision,
            lineup: { ...HOME_SNAPSHOT.lineup },
            substitutionCount: HOME_SNAPSHOT.substitutionCount,
            history: [...HOME_SNAPSHOT.history],
          }).catch(() => {});
        }
        setLoadStatus("ready");
        setVersion((v) => v + 1);
      })
      .catch(() => {
        if (!cancelled) setLoadStatus("ready");
      });
    return () => { cancelled = true; };
  }, []);

  // ---------------------------------------------------------------------------
  // Derived snapshots
  // ---------------------------------------------------------------------------
  const homeSnap = useMemo(
    () => dualRef.current.getSnapshot("home"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version]
  );
  const awaySnap = useMemo(
    () => dualRef.current.getSnapshot("away"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version]
  );

  // ---------------------------------------------------------------------------
  // openBenchPanel — pure read
  // ---------------------------------------------------------------------------
  const openBenchPanel = useCallback((side: "home" | "away", slot: Slot): BenchPanel => {
    const allCandidates = side === "home" ? HOME_BENCH_CANDIDATES : AWAY_BENCH_CANDIDATES;
    const slotCandidates = candidatesForSlot(allCandidates as BenchCandidate[], slot);
    return dualRef.current.buildBenchPanel(side, slot, slotCandidates);
  }, []);

  // ---------------------------------------------------------------------------
  // previewSwap — pure read
  // ---------------------------------------------------------------------------
  const previewSwap = useCallback(
    (side: "home" | "away", pid: PlayerId, slot: Slot, outgoing: PlayerId): PreviewResult =>
      dualRef.current.previewSwap(side, pid, slot, outgoing),
    []
  );

  // ---------------------------------------------------------------------------
  // commitHomeSwap — scratch → IDB → applyFromScratch
  // ---------------------------------------------------------------------------
  const commitHomeSwap = useCallback(async (pid: PlayerId, slot: Slot): Promise<ConfirmSwapResult> => {
    const dual = dualRef.current;
    const ms = dual.getHomeLiveState();
    const baseSnap = dual.getHomeBaseSnapshot();
    const result = await confirmSwapCore(
      ms,
      baseSnap,
      ms.revision,
      pid,
      persistConfirmSwap,
      slot,
    );
    setConfirmedHomeSwap(result);
    setVersion((v) => v + 1);
    return result;
  }, []);

  // ---------------------------------------------------------------------------
  // commitAwaySwap — in-memory only
  // ---------------------------------------------------------------------------
  const commitAwaySwap = useCallback(
    (pid: PlayerId, slot: Slot, outgoing: PlayerId): ConfirmSwapResult => {
      const result = dualRef.current.commitAwaySwap(slot, outgoing, pid);
      setVersion((v) => v + 1);
      return result;
    },
    []
  );

  // ---------------------------------------------------------------------------
  // resetAwayForReplay
  // ---------------------------------------------------------------------------
  const resetAwayForReplay = useCallback(() => {
    dualRef.current.resetAway();
    setVersion((v) => v + 1);
  }, []);

  // ---------------------------------------------------------------------------
  // restartDemo — save first, then reset (a failed save leaves the match as it was)
  // ---------------------------------------------------------------------------
  const restartDemo = useCallback(async () => {
    dualRef.current = await restartDemoCore();
    setConfirmedHomeSwap(null);
    setVersion((v) => v + 1);
  }, []);
  return {
    restartDemo,
    loadStatus,
    homeSnap,
    awaySnap,
    confirmedHomeSwap,
    openBenchPanel,
    previewSwap,
    commitHomeSwap,
    commitAwaySwap,
    resetAwayForReplay,
  };
}
