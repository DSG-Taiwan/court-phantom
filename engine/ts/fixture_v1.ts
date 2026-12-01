/**
 * Court Phantom — engine contract v1 fixture data (TypeScript).
 * Transcribed verbatim from COURT-PHANTOM-CONTRACT-V1.md §Seeded fixture.
 * Python reference: engine/fixture_v1.py
 */

import type { FixtureData } from "./types";

export const FIXTURE: FixtureData = {
  match_revision: "fixture-v1",
  substitution_cap: 15,
  substitution_count: 14,
  starting_lineup: {
    1: "p_S1",
    2: "p_S2",
    3: "p_S3",
    4: "p_OUT",
    5: "p_S5",
    6: "p_S6",
  },
  displayed_lineup: {
    1: "p_S1",
    2: "p_S2",
    3: "p_S3",
    4: "p_OUT",
    5: "p_S5",
    6: "p_S6",
  },
  // 14-entry substitution log. Replaying from starting_lineup yields displayed_lineup
  // at count 14 with zero slot-4 entries, p_A never appearing, p_B once in slot 2.
  sub_history: [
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
  target_slot: 4,
};
