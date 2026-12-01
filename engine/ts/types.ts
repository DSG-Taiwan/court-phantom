/**
 * Court Phantom — engine contract v1 types.
 * NCAA Women's DI. Pure TypeScript.
 * Canonical source: COURT-PHANTOM-CONTRACT-V1.md §Eligibility response shape
 */

// ---------------------------------------------------------------------------
// Core eligibility types
// ---------------------------------------------------------------------------

export type EligibilityReason =
  | "legal"
  | "wrong_slot_reentry"
  | "libero_conflict"
  | "cap_exceeded"
  | "consecutive_request_pending"
  | "invalid_timing"
  | "barred"
  | "invalid_player";

export interface EligibilityResult {
  player_id: string;
  eligible: boolean;
  reason: EligibilityReason;
  sub_count_after: number;
  subs_remaining_after: number;
  cap_cost_note?: string;
}

// ---------------------------------------------------------------------------
// Hold — always present once in every result set (contract §Hold and blocked-move)
// ---------------------------------------------------------------------------

export interface HoldResult {
  action: "hold";
  eligible: true;
  reason: "legal";
}

// ---------------------------------------------------------------------------
// Fixture / match state types
// ---------------------------------------------------------------------------

export interface SubHistoryEntry {
  seq: number;
  slot: number;
  player_out: string;
  player_in: string;
}

export interface FixtureData {
  match_revision: string;
  substitution_cap: number;
  substitution_count: number;
  starting_lineup: Record<number, string>;
  displayed_lineup: Record<number, string>;
  sub_history: SubHistoryEntry[];
  target_slot: number;
}
