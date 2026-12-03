/**
 * Court Phantom — MatchState engine, contract v1.
 * Pure TypeScript, no side effects, no network.
 * Mirrors engine/ts/eligibility.ts; co-located for HUD bundling.
 *
 * Contract refs:
 *   COURT-PHANTOM-CONTRACT-V1.md §Repeat-confirm
 *   contract-amendments.md — Hold exactly once; preview cannot mutate state.
 */

import type {
  Slot,
  PlayerId,
  SubHistoryEntry,
  MatchSnapshot,
  EligibilityResult,
  HoldResult,
  ResultSetEntry,
  Swap,
  ConfirmSwapResult,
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
  lineup: Record<Slot, PlayerId>;
  history: SubHistoryEntry[];
  substitutionCount: number;
  readonly substitutionCap: number;
  readonly targetSlot: Slot;
  private firstEntrySlot: Map<PlayerId, Slot>;

  constructor(snapshot: MatchSnapshot) {
    this.revision = snapshot.revision;
    this.lineup = { ...snapshot.lineup } as Record<Slot, PlayerId>;
    this.history = [...snapshot.history] as SubHistoryEntry[];
    this.substitutionCount = snapshot.substitutionCount;
    this.substitutionCap = snapshot.substitutionCap;
    this.targetSlot = snapshot.targetSlot;
    // Seed first-entry slots from starting lineup.
    this.firstEntrySlot = new Map<PlayerId, Slot>();
    for (const [slotStr, pid] of Object.entries(snapshot.startingLineup)) {
      this.firstEntrySlot.set(pid, Number(slotStr) as Slot);
    }
    // Walk history to fill gaps for bench players.
    for (const entry of snapshot.history) {
      if (!this.firstEntrySlot.has(entry.player_in)) {
        this.firstEntrySlot.set(entry.player_in, entry.slot as Slot);
      }
    }
  }

  applyEntry(entry: SubHistoryEntry): void {
    const { seq, slot, player_out, player_in } = entry;
    const slotKey = slot as Slot;
    const onCourt = new Set(Object.values(this.lineup));

    if (onCourt.has(player_in)) {
      throw new Error(
        `On-court violation at seq ${seq}: ${player_in} already on court.`
      );
    }
    const firstSlot = this.firstEntrySlot.get(player_in);
    if (firstSlot !== undefined && firstSlot !== slotKey) {
      throw new Error(
        `Slot rule violation at seq ${seq}: ${player_in} first entered slot ${firstSlot}, proposed ${slotKey}.`
      );
    }
    if (this.lineup[slotKey] !== player_out) {
      throw new Error(
        `seq ${seq}: lineup[${slotKey}]=${JSON.stringify(this.lineup[slotKey])}, expected ${JSON.stringify(player_out)}`
      );
    }
    this.lineup[slotKey] = player_in;
    this.substitutionCount += 1;
    this.history.push(entry);
    if (!this.firstEntrySlot.has(player_in)) {
      this.firstEntrySlot.set(player_in, slotKey);
    }
  }

  /**
   * Atomically verify revision, apply swap, advance revision.
   * Per contract: revision check + lineup save + count increment + history append.
   * Throws RevisionMismatchError on stale revision.
   */
  confirmSwap(req: { expected_revision: string; swap: Swap }): ConfirmSwapResult {
    if (this.revision !== req.expected_revision) {
      throw new RevisionMismatchError(req.expected_revision, this.revision);
    }
    const entry: SubHistoryEntry = {
      seq: this.substitutionCount + 1,
      slot: req.swap.slot,
      player_out: req.swap.outgoing,
      player_in: req.swap.incoming,
    };
    this.applyEntry(entry);
    this.revision = `${req.expected_revision}-after-swap`;
    return {
      revision: this.revision,
      substitution_count: this.substitutionCount,
      subs_remaining: this.substitutionCap - this.substitutionCount,
      history_length: this.history.length,
    };
  }

  getFirstEntrySlot(pid: PlayerId): Slot | undefined {
    return this.firstEntrySlot.get(pid);
  }

  /**
   * Copy validated post-swap state from a scratch instance into this one.
   * Called by useMatchState after the IDB transaction commits, so Step 3
   * never re-runs the revision check and cannot race with a concurrent call.
   */
  applyFromScratch(scratch: MatchState): void {
    this.revision = scratch.revision;
    this.lineup = { ...scratch.lineup } as Record<Slot, PlayerId>;
    this.substitutionCount = scratch.substitutionCount;
    this.history = [...scratch.history];
  }
}

// ---------------------------------------------------------------------------
// checkEligibility — pure, reads state only, never mutates
// ---------------------------------------------------------------------------

export function checkEligibility(
  state: MatchState,
  pid: PlayerId,
  proposedSlot: Slot,
  outgoing: PlayerId
): EligibilityResult {
  const count = state.substitutionCount;
  const cap = state.substitutionCap;
  const onCourt = new Set(Object.values(state.lineup));
  const swap: Swap = { slot: proposedSlot, outgoing, incoming: pid };

  if (count >= cap) {
    return { action: "swap", player_id: pid, eligible: false, reason: "cap_exceeded", sub_count_after: count, subs_remaining_after: 0, swap };
  }
  if (onCourt.has(pid)) {
    return { action: "swap", player_id: pid, eligible: false, reason: "barred", sub_count_after: count, subs_remaining_after: cap - count, swap };
  }
  const originalSlot = state.getFirstEntrySlot(pid);
  if (originalSlot !== undefined && originalSlot !== proposedSlot) {
    return { action: "swap", player_id: pid, eligible: false, reason: "wrong_slot_reentry", sub_count_after: count, subs_remaining_after: cap - count, swap };
  }

  const countAfter = count + 1;
  const remainingAfter = cap - countAfter;
  const result: EligibilityResult = {
    action: "swap",
    player_id: pid,
    eligible: true,
    reason: "legal",
    sub_count_after: countAfter,
    subs_remaining_after: remainingAfter,
    swap,
  };
  if (countAfter >= cap) {
    result.cap_cost_note =
      "After this sub the cap is reached — the outgoing player cannot return this set.";
  }
  return result;
}

// ---------------------------------------------------------------------------
// buildResultSet — Hold exactly once, then one result per candidate
// ---------------------------------------------------------------------------

export interface Candidate {
  player_id: PlayerId;
  proposed_slot: Slot;
  outgoing: PlayerId;
}

export function buildResultSet(
  state: MatchState,
  candidates: Candidate[]
): ResultSetEntry[] {
  const hold: HoldResult = { action: "hold", eligible: true, reason: "legal" };
  const results = candidates.map((c) =>
    checkEligibility(state, c.player_id, c.proposed_slot, c.outgoing)
  );
  return [hold, ...results];
}
