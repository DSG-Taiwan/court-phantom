/**
 * Court Phantom — eligibility engine, contract v1.
 * NCAA Women's DI, pure TypeScript.
 *
 * Implements:
 *   - MatchState: replay sub history, track first-entry slot, confirm swap
 *   - checkEligibility: derive EligibilityResult from live state only
 *   - buildResultSet: return exactly one Hold plus one result per candidate
 *
 * Contract refs: COURT-PHANTOM-CONTRACT-V1.md §Six corrections (3–6),
 *                §Hold and blocked-move result definitions,
 *                §Repeat-confirm contract.
 * Python reference: engine/fixture_test.py :: check_eligibility / MatchState
 */

import type {
  EligibilityResult,
  HoldResult,
  SubHistoryEntry,
  FixtureData,
} from "./types";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class RevisionMismatchError extends Error {
  constructor(expected: string, current: string) {
    super(`revision mismatch: expected "${expected}", current "${current}"`);
    this.name = "RevisionMismatchError";
  }
}

// ---------------------------------------------------------------------------
// MatchState
// ---------------------------------------------------------------------------

export class MatchState {
  revision: string;
  lineup: Record<number, string>;
  subHistory: SubHistoryEntry[];
  substitutionCount: number;
  readonly substitutionCap: number;

  /**
   * firstEntrySlot tracks the slot each player first occupied (starters seeded
   * from starting_lineup). Used for the slot-rule check on re-entry.
   */
  private firstEntrySlot: Map<string, number>;

  constructor(fixture: FixtureData) {
    this.revision = fixture.match_revision;
    this.lineup = { ...fixture.starting_lineup };
    this.subHistory = [];
    this.substitutionCount = 0;
    this.substitutionCap = fixture.substitution_cap;
    // Seed first-entry slots from starting lineup so returning starters are
    // bound to their original slot from kick-off.
    this.firstEntrySlot = new Map(
      Object.entries(fixture.starting_lineup).map(([slot, player]) => [
        player,
        Number(slot),
      ])
    );
  }

  /** Apply one substitution entry. Throws on slot-rule or on-court violations. */
  applyEntry(entry: SubHistoryEntry): void {
    const { seq, slot, player_out, player_in } = entry;

    // On-court guard: incoming player must not already be on court.
    const onCourt = new Set(Object.values(this.lineup));
    if (onCourt.has(player_in)) {
      throw new Error(
        `On-court violation at seq ${seq}: ${player_in} is already on court.`
      );
    }

    // Slot rule: re-entrant player must use their original slot.
    const firstSlot = this.firstEntrySlot.get(player_in);
    if (firstSlot !== undefined && firstSlot !== slot) {
      throw new Error(
        `Slot rule violation at seq ${seq}: ${player_in} first entered slot ${firstSlot}, proposed slot ${slot}.`
      );
    }

    // Lineup consistency check.
    if (this.lineup[slot] !== player_out) {
      throw new Error(
        `seq ${seq}: lineup[${slot}]=${JSON.stringify(this.lineup[slot])}, expected ${JSON.stringify(player_out)}`
      );
    }

    this.lineup[slot] = player_in;
    this.substitutionCount += 1;
    this.subHistory.push(entry);

    // Record first-entry slot for the incoming player if new.
    if (!this.firstEntrySlot.has(player_in)) {
      this.firstEntrySlot.set(player_in, slot);
    }
  }

  /**
   * Atomically verify revision, apply swap, advance revision.
   * Throws RevisionMismatchError if expected_revision does not match current.
   * Per contract §Repeat-confirm: revision check + lineup save + count increment
   * + history append happen together (in-memory here; real impl uses IndexedDB).
   */
  confirmSwap(
    expectedRevision: string,
    slot: number,
    playerOut: string,
    playerIn: string
  ): {
    revision: string;
    substitution_count: number;
    subs_remaining: number;
    history_length: number;
  } {
    if (this.revision !== expectedRevision) {
      throw new RevisionMismatchError(expectedRevision, this.revision);
    }
    const entry: SubHistoryEntry = {
      seq: this.substitutionCount + 1,
      slot,
      player_out: playerOut,
      player_in: playerIn,
    };
    this.applyEntry(entry);
    this.revision = `${expectedRevision}-after-swap`;
    return {
      revision: this.revision,
      substitution_count: this.substitutionCount,
      subs_remaining: this.substitutionCap - this.substitutionCount,
      history_length: this.subHistory.length,
    };
  }

  /** Expose firstEntrySlot for eligibility check (read-only view). */
  getFirstEntrySlot(playerId: string): number | undefined {
    return this.firstEntrySlot.get(playerId);
  }
}

// ---------------------------------------------------------------------------
// checkEligibility
// ---------------------------------------------------------------------------

/**
 * Derive eligibility from live state only — no pre-computed flags.
 * Rules applied (contract §Six corrections, corrections 3–6):
 *   - Cap check (count must be < cap)
 *   - On-court check (player must be off court)
 *   - Slot-rule check (original slot must match proposed slot)
 *   - Cap-cost note when this sub would reach the cap
 */
export function checkEligibility(
  state: MatchState,
  playerId: string,
  proposedSlot: number
): EligibilityResult {
  const count = state.substitutionCount;
  const cap = state.substitutionCap;
  const onCourt = new Set(Object.values(state.lineup));

  // Cap check.
  if (count >= cap) {
    return {
      player_id: playerId,
      eligible: false,
      reason: "cap_exceeded",
      sub_count_after: count,
      subs_remaining_after: 0,
    };
  }

  // On-court check.
  if (onCourt.has(playerId)) {
    return {
      player_id: playerId,
      eligible: false,
      reason: "barred",
      sub_count_after: count,
      subs_remaining_after: cap - count,
    };
  }

  // Slot-rule check.
  const originalSlot = state.getFirstEntrySlot(playerId);
  if (originalSlot !== undefined && originalSlot !== proposedSlot) {
    return {
      player_id: playerId,
      eligible: false,
      reason: "wrong_slot_reentry",
      sub_count_after: count,          // blocked — count unchanged
      subs_remaining_after: cap - count,
    };
  }

  // Legal entry.
  const countAfter = count + 1;
  const remainingAfter = cap - countAfter;
  const result: EligibilityResult = {
    player_id: playerId,
    eligible: true,
    reason: "legal",
    sub_count_after: countAfter,
    subs_remaining_after: remainingAfter,
  };
  if (countAfter >= cap) {
    result.cap_cost_note =
      "After this substitution the cap is reached; " +
      "the outgoing player cannot return by regular substitution this set.";
  }
  return result;
}

// ---------------------------------------------------------------------------
// buildResultSet
// ---------------------------------------------------------------------------

/**
 * Return exactly one Hold followed by one EligibilityResult per candidate.
 * Contract §Hold: "Hold appears exactly once, including empty and all-blocked result sets."
 */
export function buildResultSet(
  state: MatchState,
  candidates: Array<{ player_id: string; proposed_slot: number }>
): [HoldResult, ...EligibilityResult[]] {
  const hold: HoldResult = { action: "hold", eligible: true, reason: "legal" };
  const results = candidates.map(({ player_id, proposed_slot }) =>
    checkEligibility(state, player_id, proposed_slot)
  );
  return [hold, ...results];
}

