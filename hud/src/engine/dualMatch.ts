/**
 * Court Phantom — DualMatchState
 *
 * Owns two independent MatchState instances (home + away).
 * The existing engine (MatchState, checkEligibility, buildResultSet) is reused
 * symmetrically for both teams — no forking, no duplication.
 *
 * Key design rule (preserves contract §Repeat-confirm):
 *   commitHomeSwap  → calls confirmSwapCore → IDB write → advances home revision.
 *   commitAwaySwap  → calls MatchState.confirmSwap in-memory only (away team is
 *                     preview-tracked; full IDB for away is out of scope v1).
 *   previewSwap     → reads from a fresh scratch MatchState; never mutates either
 *                     live instance. Used for opponent counter preview.
 *
 * "Commit opponent sub preserves my lineup, count, and history" is enforced by
 * routing all away commits through the away-only MatchState instance.
 */

import { MatchState, checkEligibility, buildResultSet, RevisionMismatchError } from "./matchState";
import type {
  MatchSnapshot, Slot, PlayerId, SubHistoryEntry,
  EligibilityResult, ResultSetEntry, ConfirmSwapResult,
} from "./types";

export type TeamSide = "home" | "away";

export interface TeamSnapshot {
  side: TeamSide;
  revision: string;
  lineup: Record<Slot, PlayerId>;
  substitutionCount: number;
  substitutionCap: number;
  history: SubHistoryEntry[];
  targetSlot: Slot;
}

export interface BenchCandidate {
  player_id: PlayerId;
  proposed_slot: Slot;
  outgoing: PlayerId;
}

/** Full eligibility panel for one team tapping one slot. */
export interface BenchPanel {
  side: TeamSide;
  slot: Slot;
  outgoing: PlayerId;
  results: ResultSetEntry[];
}

export interface PreviewResult {
  eligibility: EligibilityResult;
  /** New lineup if the swap were committed (read-only, not applied). */
  projectedLineup: Record<Slot, PlayerId>;
  projectedCount: number;
}

// ---------------------------------------------------------------------------
// DualMatchState
// ---------------------------------------------------------------------------

export class DualMatchState {
  private home: MatchState;
  private away: MatchState;
  private homeBaseSnap: MatchSnapshot;
  private awayBaseSnap: MatchSnapshot;

  constructor(homeSnap: MatchSnapshot, awaySnap: MatchSnapshot) {
    this.home = new MatchState(homeSnap);
    this.away = new MatchState(awaySnap);
    this.homeBaseSnap = homeSnap;
    this.awayBaseSnap = awaySnap;
  }

  // ---------------------------------------------------------------------------
  // Read-only snapshots
  // ---------------------------------------------------------------------------

  getSnapshot(side: TeamSide): TeamSnapshot {
    const ms = side === "home" ? this.home : this.away;
    return {
      side,
      revision: ms.revision,
      lineup: { ...ms.lineup } as Record<Slot, PlayerId>,
      substitutionCount: ms.substitutionCount,
      substitutionCap: ms.substitutionCap,
      history: [...ms.history] as SubHistoryEntry[],
      targetSlot: ms.targetSlot,
    };
  }

  getRawState(side: TeamSide): MatchState {
    return side === "home" ? this.home : this.away;
  }

  getBaseSnap(side: TeamSide): MatchSnapshot {
    return side === "home" ? this.homeBaseSnap : this.awayBaseSnap;
  }

  // ---------------------------------------------------------------------------
  // Eligibility — open bench panel for any slot on either team
  // ---------------------------------------------------------------------------

  buildBenchPanel(side: TeamSide, slot: Slot, candidates: BenchCandidate[]): BenchPanel {
    const ms = side === "home" ? this.home : this.away;
    const outgoing = ms.lineup[slot];
    // Filter candidates to those proposing this slot
    // The outgoing player is whoever is on court at that slot right now.
    const forSlot = candidates.filter((c) => c.proposed_slot === slot).map((c) => ({ ...c, outgoing }));
    const results = buildResultSet(ms, forSlot);
    return { side, slot, outgoing, results };
  }

  /** Check one candidate's eligibility without building a full panel. */
  checkOne(side: TeamSide, playerId: PlayerId, slot: Slot, outgoing: PlayerId): EligibilityResult {
    const ms = side === "home" ? this.home : this.away;
    return checkEligibility(ms, playerId, slot, outgoing);
  }

  // ---------------------------------------------------------------------------
  // Preview — scratch only, neither live state is touched
  // ---------------------------------------------------------------------------

  previewSwap(
    side: TeamSide,
    playerId: PlayerId,
    slot: Slot,
    outgoing: PlayerId,
  ): PreviewResult {
    const ms = side === "home" ? this.home : this.away;
    const base = side === "home" ? this.homeBaseSnap : this.awayBaseSnap;
    const eligibility = checkEligibility(ms, playerId, slot, outgoing);

    if (!eligibility.eligible) {
      return {
        eligibility,
        projectedLineup: { ...ms.lineup } as Record<Slot, PlayerId>,
        projectedCount: ms.substitutionCount,
      };
    }

    // Build scratch to get projected lineup
    const scratch = new MatchState({
      ...base,
      revision: ms.revision,
      lineup: { ...ms.lineup } as typeof base.lineup,
      substitutionCount: ms.substitutionCount,
      history: [...ms.history] as readonly SubHistoryEntry[],
    });
    scratch.confirmSwap({
      expected_revision: ms.revision,
      swap: { slot, outgoing, incoming: playerId },
    });

    return {
      eligibility,
      projectedLineup: { ...scratch.lineup } as Record<Slot, PlayerId>,
      projectedCount: scratch.substitutionCount,
    };
  }

  // ---------------------------------------------------------------------------
  // Commit — away is in-memory only (v1); home goes through confirmSwapCore
  // ---------------------------------------------------------------------------

  /**
   * Commit an away swap in-memory only.
   * Does NOT touch home state or IDB.
   * Returns the ConfirmSwapResult from MatchState.confirmSwap.
   */
  commitAwaySwap(
    slot: Slot,
    outgoing: PlayerId,
    incoming: PlayerId,
  ): ConfirmSwapResult {
    return this.away.confirmSwap({
      expected_revision: this.away.revision,
      swap: { slot, outgoing, incoming },
    });
  }

  /**
   * Reset away to its original snapshot (undo all in-memory away commits).
   * Used for "replay from same seed" — does not touch home state.
   */
  resetAway(): void {
    this.away = new MatchState(this.awayBaseSnap);
  }

  /**
   * Reset home to its original snapshot (in-memory only — IDB not cleared).
   * Used for simulation replay only. The committed IDB record is unchanged.
   */
  resetHomeForReplay(): void {
    this.home = new MatchState(this.homeBaseSnap);
  }

  /** Expose home state for use with confirmSwapCore (IDB path). */
  getHomeLiveState(): MatchState { return this.home; }
  getHomeBaseSnapshot(): MatchSnapshot { return this.homeBaseSnap; }

  /** Apply external home state advance (called by useMatchState after IDB commits). */
  applyHomeFromScratch(scratch: MatchState): void {
    this.home.applyFromScratch(scratch);
  }
}

export { RevisionMismatchError };
