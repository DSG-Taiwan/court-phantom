/**
 * Court Phantom — seeded fixture for the HUD, contract v1.
 * Transcribed from COURT-PHANTOM-CONTRACT-V1.md §Seeded fixture.
 * Projections are fixture values, not model outputs.
 */

import type { MatchSnapshot, PlayerProjection } from "./types";

export const FIXTURE_SNAPSHOT: MatchSnapshot = {
  revision: "fixture-v1",
  profile: "ncaa_women_di",
  context: "regular_season",
  substitutionCap: 15,
  substitutionCount: 14,
  targetSlot: 4,
  requestTiming: "after_completed_rally",
  consecutiveRequestPending: false,
  winProbabilityBase: 0.54,
  startingLineup: {
    1: "p_S1",
    2: "p_S2",
    3: "p_S3",
    4: "p_OUT",
    5: "p_S5",
    6: "p_S6",
  },
  lineup: {
    1: "p_S1",
    2: "p_S2",
    3: "p_S3",
    4: "p_OUT",
    5: "p_S5",
    6: "p_S6",
  },
  history: [
    { seq: 1,  slot: 2, player_out: "p_S2",   player_in: "p_B"    },
    { seq: 2,  slot: 1, player_out: "p_S1",   player_in: "p_SUB1" },
    { seq: 3,  slot: 5, player_out: "p_S5",   player_in: "p_SUB2" },
    { seq: 4,  slot: 3, player_out: "p_S3",   player_in: "p_SUB3" },
    { seq: 5,  slot: 2, player_out: "p_B",    player_in: "p_S2"   },
    { seq: 6,  slot: 5, player_out: "p_SUB2", player_in: "p_S5"   },
    { seq: 7,  slot: 1, player_out: "p_SUB1", player_in: "p_S1"   },
    { seq: 8,  slot: 6, player_out: "p_S6",   player_in: "p_SUB4" },
    { seq: 9,  slot: 3, player_out: "p_SUB3", player_in: "p_S3"   },
    { seq: 10, slot: 5, player_out: "p_S5",   player_in: "p_SUB5" },
    { seq: 11, slot: 6, player_out: "p_SUB4", player_in: "p_S6"   },
    { seq: 12, slot: 5, player_out: "p_SUB5", player_in: "p_S5"   },
    { seq: 13, slot: 2, player_out: "p_S2",   player_in: "p_SUB6" },
    { seq: 14, slot: 2, player_out: "p_SUB6", player_in: "p_S2"   },
  ],
};

export const PLAYER_NAMES: Record<string, string> = {
  p_S1:   "Morgan S1",
  p_S2:   "Taylor S2",
  p_S3:   "Jordan S3",
  p_OUT:  "Casey OUT",
  p_S5:   "Riley S5",
  p_S6:   "Avery S6",
  p_A:    "Passer A",
  p_B:    "Passer B",
  p_SUB1: "Sub 1",
  p_SUB2: "Sub 2",
  p_SUB3: "Sub 3",
  p_SUB4: "Sub 4",
  p_SUB5: "Sub 5",
  p_SUB6: "Sub 6",
};

/** Bench candidates for the target slot (slot 4). */
export const BENCH_CANDIDATES = [
  { player_id: "p_A", proposed_slot: 4 as const, outgoing: "p_OUT" },
  { player_id: "p_B", proposed_slot: 4 as const, outgoing: "p_OUT" },
];

/** Seeded projections. Fixture values only — not model outputs. */
export const PLAYER_PROJECTIONS: PlayerProjection[] = [
  {
    player_id: "p_A",
    win_probability_with: 0.72,
    rotation_cost_note: "After this sub, outgoing player cannot return this set.",
  },
  {
    player_id: "p_B",
    win_probability_with: 0.0, // blocked — no projection shown
  },
];

/** Serve target — slot 1 is current server; opposing team targets slot 2 zone. */
export const SERVE_TARGET = {
  servingSlot: 1 as const,
  targetZone: "right-back" as const, // zone description, separate from service-order slot
  description: "Opposing server targeting right-back zone — passer gap at slot 4.",
};
