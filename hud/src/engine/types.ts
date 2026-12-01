/**
 * Court Phantom — shared engine types, contract v1.
 * Source of truth: COURT-PHANTOM-CONTRACT-V1.md and COURT-PHANTOM-CONTRACT-REVIEW.md.
 * HUD consumes these; never duplicate or shadow them.
 */

export type Slot = 1 | 2 | 3 | 4 | 5 | 6;
export type PlayerId = string;

export type EligibilityReason =
  | "legal"
  | "wrong_slot_reentry"
  | "libero_conflict"
  | "cap_exceeded"
  | "consecutive_request_pending"
  | "invalid_timing"
  | "barred"
  | "invalid_player";

/** Swap proposal — the outgoing player must match the current lineup in that slot. */
export interface Swap {
  slot: Slot;
  outgoing: PlayerId;
  incoming: PlayerId;
}

/** Per-player eligibility result. */
export interface EligibilityResult {
  action: "swap";
  player_id: PlayerId;
  eligible: boolean;
  reason: EligibilityReason;
  sub_count_after: number;
  subs_remaining_after: number;
  cap_cost_note?: string;
  swap: Swap;
}

/** Hold — always present exactly once in every result set. */
export interface HoldResult {
  action: "hold";
  eligible: true;
  reason: "legal";
}

export type ResultSetEntry = HoldResult | EligibilityResult;

/** Substitution history entry. */
export interface SubHistoryEntry {
  seq: number;
  slot: Slot;
  player_out: PlayerId;
  player_in: PlayerId;
}

/** Full match snapshot used by the engine and HUD. */
export interface MatchSnapshot {
  revision: string;
  profile: "ncaa_women_di";
  context: "regular_season";
  lineup: Readonly<Record<Slot, PlayerId>>;
  startingLineup: Readonly<Record<Slot, PlayerId>>;
  substitutionCount: number;
  substitutionCap: number;
  history: readonly SubHistoryEntry[];
  requestTiming: "before_set" | "after_completed_rally" | "closed";
  consecutiveRequestPending: boolean;
  targetSlot: Slot;
  /** Projected win probability if no swap is made. Fixture value. */
  winProbabilityBase: number;
}

/** Seeded per-player projection. Not a model output. */
export interface PlayerProjection {
  player_id: PlayerId;
  win_probability_with: number;
  rotation_cost_note?: string;
}

export interface ConfirmSwapRequest {
  expected_revision: string;
  swap: Swap;
}

export interface ConfirmSwapResult {
  revision: string;
  substitution_count: number;
  subs_remaining: number;
  history_length: number;
}
