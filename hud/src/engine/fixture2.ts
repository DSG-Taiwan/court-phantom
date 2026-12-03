/**
 * Court Phantom — dual-match fixture (home + away).
 *
 * Extends fixture_v1 with a full opponent lineup, bench, and one seeded
 * counter-substitution that closes the passing matchup opened by our swap.
 *
 * All projections are fixture values — not model outputs.
 * Label them as estimates in every surface that shows them.
 */

import type { MatchSnapshot } from "./types";

// ---------------------------------------------------------------------------
// Home team (unchanged from fixture_v1 — reuses FIXTURE_SNAPSHOT from fixture.ts)
// ---------------------------------------------------------------------------

export { FIXTURE_SNAPSHOT as HOME_SNAPSHOT } from "./fixture";
export { PLAYER_NAMES as HOME_PLAYER_NAMES } from "./fixture";
export { BENCH_CANDIDATES as HOME_BENCH_CANDIDATES } from "./fixture";
export { PLAYER_PROJECTIONS as HOME_PLAYER_PROJECTIONS } from "./fixture";
export { SERVE_TARGET } from "./fixture";

// ---------------------------------------------------------------------------
// Away team
// ---------------------------------------------------------------------------

/**
 * Away lineup at the moment of the dual-match snapshot.
 * They are serving from slot 1 (right-back), currently the starting passer
 * in their slot 4 is on court. Their sub count is 11 of 15.
 */
export const AWAY_SNAPSHOT: MatchSnapshot = {
  revision: "fixture-v1-away",
  profile: "ncaa_women_di",
  context: "regular_season",
  substitutionCap: 15,
  substitutionCount: 11,
  targetSlot: 4,          // their slot under our serve pressure (mirror of ours)
  requestTiming: "after_completed_rally",
  consecutiveRequestPending: false,
  winProbabilityBase: 0.46,  // from their perspective (1 − home 0.54 roughly)
  startingLineup: {
    1: "o_S1",
    2: "o_S2",
    3: "o_S3",
    4: "o_S4",
    5: "o_S5",
    6: "o_S6",
  },
  lineup: {
    1: "o_S1",   // server — slot 1 is current server
    2: "o_S2",
    3: "o_S3",
    4: "o_S4",   // their passer in slot 4 — will be targeted by our serve
    5: "o_S5",
    6: "o_S6",
  },
  history: [
    // 11 prior subs — enough prior history to show slot-rule enforcement
    { seq: 1,  slot: 2, player_out: "o_S2",   player_in: "o_SUB1" },
    { seq: 2,  slot: 3, player_out: "o_S3",   player_in: "o_SUB2" },
    { seq: 3,  slot: 5, player_out: "o_S5",   player_in: "o_SUB3" },
    { seq: 4,  slot: 2, player_out: "o_SUB1", player_in: "o_S2"   },
    { seq: 5,  slot: 3, player_out: "o_SUB2", player_in: "o_S3"   },
    { seq: 6,  slot: 5, player_out: "o_SUB3", player_in: "o_S5"   },
    { seq: 7,  slot: 6, player_out: "o_S6",   player_in: "o_SUB4" },
    { seq: 8,  slot: 1, player_out: "o_S1",   player_in: "o_SUB5" },
    { seq: 9,  slot: 6, player_out: "o_SUB4", player_in: "o_S6"   },
    { seq: 10, slot: 1, player_out: "o_SUB5", player_in: "o_S1"   },
    { seq: 11, slot: 2, player_out: "o_S2",   player_in: "o_SUB6" },
  ],
};

export const AWAY_PLAYER_NAMES: Record<string, string> = {
  o_S1:   "Rivera",    // server
  o_S2:   "Chen",
  o_S3:   "Okafor",
  o_S4:   "Petrov",    // passer in slot 4 — targeted by our serve
  o_S5:   "Santos",
  o_S6:   "Müller",
  o_SUB1: "Opp Sub 1",
  o_SUB2: "Opp Sub 2",
  o_SUB3: "Opp Sub 3",
  o_SUB4: "Opp Sub 4",
  o_SUB5: "Opp Sub 5",
  o_SUB6: "Opp Sub 6",
  o_PASS: "Nakamura",  // elite passer — their counter-sub
};

/**
 * Bench candidates the opponent can use for slot 4.
 * o_PASS (Nakamura) — legal, never entered this set, elite passer.
 * o_S2   — currently o_SUB6 is in slot 2; o_S2's first entry was slot 2;
 *          trying slot 4 gives wrong_slot_reentry.
 */
export const AWAY_BENCH_CANDIDATES = [
  { player_id: "o_PASS", proposed_slot: 4 as const, outgoing: "o_S4" },
  { player_id: "o_SUB6", proposed_slot: 4 as const, outgoing: "o_S4" },  // blocked: wrong slot
];

// ---------------------------------------------------------------------------
// Serve zones and lineup states
// ---------------------------------------------------------------------------

export const ZONE_KEYS = ["slot4", "slot5", "slot6"] as const;
export type ZoneKey = (typeof ZONE_KEYS)[number];
export const DEFAULT_ZONE: ZoneKey = "slot4";

/**
 * What the simulation is told about the two teams:
 *   base           � I hold, they do not counter
 *   withA          � I swap in Passer A, they do not counter
 *   heldCountered  � I hold, they counter-sub (NOT the swapped lineup)
 *   countered      � I swap in Passer A and they counter-sub
 */
export type LineupState = "base" | "withA" | "heldCountered" | "countered";
export const LINEUP_STATES: readonly LineupState[] = ["base", "withA", "heldCountered", "countered"];

/**
 * Each zone names the home slot that covers it and the estimated side-out odds
 * for each lineup state. All numbers are fixture estimates, not model output.
 */
export interface ZoneMatchup {
  zone: ZoneKey;
  receiverSlot: 1 | 2 | 3 | 4 | 5 | 6;
  receiverId: string;
  label: string;
  sideOutOdds: number;          // base
  sideOutWithA: number;         // I swap in A
  sideOutHeldCountered: number; // I hold, they counter
  sideOutCountered: number;     // I swap, they counter
}

export const ZONE_MATCHUPS: Record<ZoneKey, ZoneMatchup> = {
  slot4: {
    zone: "slot4", receiverSlot: 4, receiverId: "p_OUT", label: "Left-front gap",
    sideOutOdds: 0.54, sideOutWithA: 0.72, sideOutHeldCountered: 0.47, sideOutCountered: 0.59,
  },
  slot5: {
    zone: "slot5", receiverSlot: 5, receiverId: "p_S5", label: "Left-back channel",
    sideOutOdds: 0.61, sideOutWithA: 0.61, sideOutHeldCountered: 0.55, sideOutCountered: 0.55,
  },
  slot6: {
    zone: "slot6", receiverSlot: 6, receiverId: "p_S6", label: "Middle-back seam",
    sideOutOdds: 0.58, sideOutWithA: 0.58, sideOutHeldCountered: 0.53, sideOutCountered: 0.53,
  },
};

// ---------------------------------------------------------------------------
// Seeded rally verdicts, one per zone and lineup state.
// A verdict is a fixture value. Replaying the same setup returns the same one.
// ---------------------------------------------------------------------------

export interface RallyOutcome {
  /** "home" wins the point, "away" wins the point */
  winner: "home" | "away";
  receiveQuality: "perfect" | "good" | "poor" | "error";
  description: string;
}

export const RALLY_OUTCOMES: Record<ZoneKey, Record<LineupState, RallyOutcome>> = {
  slot4: {
    base: {
      winner: "away", receiveQuality: "poor",
      description: "Weak pass. Their server wins the point.",
    },
    withA: {
      winner: "home", receiveQuality: "perfect",
      description: "Clean pass from Passer A. Side-out for us.",
    },
    heldCountered: {
      winner: "away", receiveQuality: "error",
      description: "Their counter finds the gap. Shanked pass, ace for their server.",
    },
    countered: {
      winner: "away", receiveQuality: "poor",
      description: "Passer A is in, but their counter changes the angle. Short pass, their point.",
    },
  },
  slot5: {
    base: {
      winner: "home", receiveQuality: "good",
      description: "Solid pass to the setter. Side-out for us.",
    },
    withA: {
      winner: "home", receiveQuality: "good",
      description: "The swap does not touch this zone. Solid pass, side-out for us.",
    },
    heldCountered: {
      winner: "away", receiveQuality: "poor",
      description: "Their counter squeezes the channel. Pass drifts off, their point.",
    },
    countered: {
      winner: "away", receiveQuality: "poor",
      description: "Their counter squeezes the channel even with the swap. Their point.",
    },
  },
  slot6: {
    base: {
      winner: "home", receiveQuality: "good",
      description: "Good read on the seam. Side-out for us.",
    },
    withA: {
      winner: "home", receiveQuality: "good",
      description: "The swap does not touch this zone. Good read, side-out for us.",
    },
    heldCountered: {
      winner: "away", receiveQuality: "poor",
      description: "Their counter splits the seam. Pass drifts off, their point.",
    },
    countered: {
      winner: "away", receiveQuality: "poor",
      description: "Their counter splits the seam even with the swap. Their point.",
    },
  },
};