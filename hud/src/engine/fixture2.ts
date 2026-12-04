/**
 * Court Phantom — dual-match fixture: our team (frozen contract fixture) and Midnight Mob.
 *
 * Both teams get two bench players, and the four of them solve four different problems
 * (see roster.ts). Eligibility is per slot, from the shared engine:
 *
 *   Us   Passer A  new to the set, legal at slot 4            steady receiver
 *        Passer B  entered slot 2 earlier: legal at slot 2 only (blocked at slot 4: wrong_slot_reentry)
 *   Mob  Nakamura  new to the set, legal anywhere             block challenger
 *        Vega      entered slot 6 earlier: legal at slot 6 only (blocked at slot 4: wrong_slot_reentry)
 *
 * Our side keeps the v1 contract numbers: 14 of 15 used, so only one of A and B can still be used.
 * Midnight Mob is 11 of 15. Its history below replays to its lineup (see dualMatch.test.ts).
 */
import type { MatchSnapshot } from "./types";

export { FIXTURE_SNAPSHOT as HOME_SNAPSHOT } from "./fixture";
export { PLAYER_NAMES as HOME_PLAYER_NAMES } from "./fixture";

export const TEAM_NAME = { home: "Us", away: "Midnight Mob" } as const;
export const TEAM_SHORT = { home: "US", away: "MOB" } as const;

export const AWAY_SNAPSHOT: MatchSnapshot = {
  revision: "fixture-v1-away",
  profile: "ncaa_women_di",
  context: "regular_season",
  substitutionCap: 15,
  substitutionCount: 11,
  targetSlot: 4,
  requestTiming: "after_completed_rally",
  consecutiveRequestPending: false,
  winProbabilityBase: 0.46,
  startingLineup: { 1: "o_S1", 2: "o_S2", 3: "o_S3", 4: "o_S4", 5: "o_S5", 6: "o_S6" },
  lineup:         { 1: "o_S1", 2: "o_SUB1", 3: "o_S3", 4: "o_S4", 5: "o_S5", 6: "o_S6" },
  history: [
    { seq: 1,  slot: 6, player_out: "o_S6",   player_in: "o_DEF"  },   // Vega's only entry: slot 6
    { seq: 2,  slot: 2, player_out: "o_S2",   player_in: "o_SUB1" },
    { seq: 3,  slot: 3, player_out: "o_S3",   player_in: "o_SUB2" },
    { seq: 4,  slot: 6, player_out: "o_DEF",  player_in: "o_S6"   },
    { seq: 5,  slot: 2, player_out: "o_SUB1", player_in: "o_S2"   },
    { seq: 6,  slot: 3, player_out: "o_SUB2", player_in: "o_S3"   },
    { seq: 7,  slot: 5, player_out: "o_S5",   player_in: "o_SUB3" },
    { seq: 8,  slot: 1, player_out: "o_S1",   player_in: "o_SUB4" },
    { seq: 9,  slot: 5, player_out: "o_SUB3", player_in: "o_S5"   },
    { seq: 10, slot: 1, player_out: "o_SUB4", player_in: "o_S1"   },
    { seq: 11, slot: 2, player_out: "o_S2",   player_in: "o_SUB1" },
  ],
};

export const AWAY_PLAYER_NAMES: Record<string, string> = {
  o_S1: "Rivera", o_S2: "Chen", o_SUB1: "Reyes", o_S3: "Okafor", o_S4: "Petrov",
  o_S5: "Santos", o_S6: "Müller",
  o_SUB2: "Mob Sub 2", o_SUB3: "Mob Sub 3", o_SUB4: "Mob Sub 4",
  o_HIT: "Nakamura", o_DEF: "Vega",
};

export interface SubCandidate { player_id: string; proposed_slot: 1 | 2 | 3 | 4 | 5 | 6; outgoing: string }

/** Candidates are listed per slot. The outgoing player is filled in from the live lineup. */
export const HOME_BENCH_CANDIDATES: SubCandidate[] = [
  { player_id: "p_A", proposed_slot: 4, outgoing: "p_OUT" },
  { player_id: "p_B", proposed_slot: 4, outgoing: "p_OUT" },   // blocked: B's only slot is 2
  { player_id: "p_B", proposed_slot: 2, outgoing: "p_S2" },
];

export const AWAY_BENCH_CANDIDATES: SubCandidate[] = [
  { player_id: "o_HIT", proposed_slot: 4, outgoing: "o_S4" },
  { player_id: "o_DEF", proposed_slot: 4, outgoing: "o_S4" },   // blocked: Vega's only slot is 6
  { player_id: "o_DEF", proposed_slot: 6, outgoing: "o_S6" },
];
