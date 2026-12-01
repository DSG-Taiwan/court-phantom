"""
Court Phantom — engine contract v1 fixture data.
NCAA Women's DI, regular season. Fixture projections only.
match_revision: "fixture-v1"
"""

FIXTURE = {
    "match_revision": "fixture-v1",
    "context": "regular_season",
    "profile": "ncaa_women_di",
    "substitution_cap": 15,
    # Starting lineup: all 6 starters on court, count 0.
    # Replaying sub_history yields displayed_lineup at count 14.
    "starting_lineup": {
        1: "p_S1",
        2: "p_S2",
        3: "p_S3",
        4: "p_OUT",
        5: "p_S5",
        6: "p_S6",
    },
    # 14-entry log. Each entry: (sequence, slot, player_out, player_in).
    # Constraints verified by fixture_test.py:
    #   - 14 total entries
    #   - slot 4: 0 entries
    #   - p_A: never appears
    #   - p_B: appears exactly once, as player_in, in slot 2 (entry 1)
    #   - replaying from starting_lineup yields displayed_lineup
    "sub_history": [
        {"seq": 1,  "slot": 2, "player_out": "p_S2",   "player_in": "p_B"},
        {"seq": 2,  "slot": 1, "player_out": "p_S1",   "player_in": "p_SUB1"},
        {"seq": 3,  "slot": 5, "player_out": "p_S5",   "player_in": "p_SUB2"},
        {"seq": 4,  "slot": 3, "player_out": "p_S3",   "player_in": "p_SUB3"},
        {"seq": 5,  "slot": 2, "player_out": "p_B",    "player_in": "p_S2"},
        {"seq": 6,  "slot": 5, "player_out": "p_SUB2", "player_in": "p_S5"},
        {"seq": 7,  "slot": 1, "player_out": "p_SUB1", "player_in": "p_S1"},
        {"seq": 8,  "slot": 6, "player_out": "p_S6",   "player_in": "p_SUB4"},
        {"seq": 9,  "slot": 3, "player_out": "p_SUB3", "player_in": "p_S3"},
        {"seq": 10, "slot": 5, "player_out": "p_S5",   "player_in": "p_SUB5"},
        {"seq": 11, "slot": 6, "player_out": "p_SUB4", "player_in": "p_S6"},
        {"seq": 12, "slot": 5, "player_out": "p_SUB5", "player_in": "p_S5"},
        {"seq": 13, "slot": 2, "player_out": "p_S2",   "player_in": "p_SUB6"},
        {"seq": 14, "slot": 2, "player_out": "p_SUB6", "player_in": "p_S2"},
    ],
    # Displayed lineup (result after replaying all 14 entries).
    "displayed_lineup": {
        1: "p_S1",
        2: "p_S2",
        3: "p_S3",
        4: "p_OUT",
        5: "p_S5",
        6: "p_S6",
    },
    "substitution_count": 14,  # count at the displayed lineup
    # Bench — players off court, relevant to the proposed swap.
    "bench": {
        "p_A": {
            "name": "Passer A",
            "service_order_slot_history": [],   # no entries this set
            "eligible_for_slot_4": True,
        },
        "p_B": {
            "name": "Passer B",
            "service_order_slot_history": [2],  # one entry, slot 2
            "eligible_for_slot_4": False,       # wrong_slot_reentry
        },
    },
    "libero_in_target_slot": False,
    "target_slot": 4,
    "request_timing": "dead_ball_after_completed_rally",
    "consecutive_request_pending": False,
    # Fixture projections — not model outputs.
    "seeded_projections": {
        "win_probability_with_A": 0.72,
        "win_probability_without_swap": 0.54,
        "rotation_cost_note": "After this sub, outgoing player cannot return this set.",
    },
}
