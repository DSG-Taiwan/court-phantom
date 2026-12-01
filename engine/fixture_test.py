"""
Court Phantom — engine contract v1 replay and double-confirm check.

Checks:
  1. Replaying 14 entries from starting_lineup yields displayed_lineup, count 14.
  2. Every entry is legal under the slot rule (re-entrant player must use original slot;
     starters' original slot is their position in starting_lineup).
  3. p_A never appears in the history.
  4. p_B appears exactly once, as player_in, in slot 2.
  5. Two confirmations with the same expected_revision leave exactly one new record,
     substitution_count 15, and 0 remaining.
  6. A starter re-entering a different slot is rejected (negative test).
  7. Fixture-level eligibility (Axel check 2): p_A and p_B proposing slot 4 return
     the agreed EligibilityResult fields, derived from replayed history and court state,
     not from the bench eligible_for_slot_4 flag.

NOTE: Persistence uses an in-memory store. The real IndexedDB transaction is not
verified here; that belongs to the Kiro offline lane (see contract §Persistence note).
"""

import sys
import copy
from fixture_v1 import FIXTURE


# ---------------------------------------------------------------------------
# Minimal in-memory engine — only what the contract check requires.
# ---------------------------------------------------------------------------

class RevisionMismatch(Exception):
    pass


class MatchState:
    """In-memory match state for contract verification."""

    def __init__(self, fixture):
        self.revision = fixture["match_revision"]
        self.lineup = copy.deepcopy(fixture["starting_lineup"])
        self.sub_history = []
        self.substitution_count = 0
        self.substitution_cap = fixture["substitution_cap"]
        # Track original slot for each player who has entered, for slot-rule check.
        # Key: player_id; value: slot they first entered (or started in).
        # Starters are seeded from starting_lineup so a returning starter is bound
        # to their original slot from kick-off, not from their first re-entry.
        self._first_entry_slot: dict[str, int] = {
            player_id: slot
            for slot, player_id in fixture["starting_lineup"].items()
        }

    def apply_entry(self, entry: dict) -> None:
        """Apply one substitution entry. Raises ValueError on a slot-rule or on-court violation."""
        slot = entry["slot"]
        player_out = entry["player_out"]
        player_in = entry["player_in"]

        # On-court guard: reject an incoming player who is already on court.
        if player_in in self.lineup.values():
            raise ValueError(
                f"On-court violation at seq {entry['seq']}: "
                f"{player_in} is already on court."
            )

        # Slot rule: if player_in has a prior entry (or is a starter), it must use that slot.
        if player_in in self._first_entry_slot:
            first = self._first_entry_slot[player_in]
            if first != slot:
                raise ValueError(
                    f"Slot rule violation at seq {entry['seq']}: "
                    f"{player_in} first entered slot {first}, proposed slot {slot}."
                )

        # Apply.
        assert self.lineup[slot] == player_out, (
            f"seq {entry['seq']}: lineup[{slot}]={self.lineup[slot]!r}, "
            f"expected {player_out!r}"
        )
        self.lineup[slot] = player_in
        self.substitution_count += 1
        self.sub_history.append(entry)

        # Record first entry slot for player_in if not already known.
        if player_in not in self._first_entry_slot:
            self._first_entry_slot[player_in] = slot

    def confirm_swap(self, expected_revision: str, slot: int,
                     player_out: str, player_in: str) -> dict:
        """
        Atomically verify revision, apply swap, advance revision.
        Returns the updated state dict.
        Raises RevisionMismatch if expected_revision does not match current.
        shortcut: revision is a simple string; real impl uses a content hash or UUID,
                  when to upgrade: before multi-client concurrent writes.
        """
        if self.revision != expected_revision:
            raise RevisionMismatch(
                f"expected {expected_revision!r}, current {self.revision!r}"
            )
        # In a real IndexedDB impl these three writes happen in one transaction.
        entry = {
            "seq": self.substitution_count + 1,
            "slot": slot,
            "player_out": player_out,
            "player_in": player_in,
        }
        self.apply_entry(entry)
        # Advance revision so a second confirm with the same expected_revision fails.
        self.revision = f"{expected_revision}-after-swap"
        return {
            "revision": self.revision,
            "substitution_count": self.substitution_count,
            "subs_remaining": self.substitution_cap - self.substitution_count,
            "history_length": len(self.sub_history),
        }


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

PASS = []
FAIL = []


def ok(name: str) -> None:
    PASS.append(name)
    print(f"  PASS  {name}")


def fail(name: str, detail: str) -> None:
    FAIL.append(name)
    print(f"  FAIL  {name}: {detail}", file=sys.stderr)


def test_replay_yields_displayed_lineup():
    """Check 1: replaying 14 entries from starting_lineup yields displayed_lineup, count 14."""
    state = MatchState(FIXTURE)
    for entry in FIXTURE["sub_history"]:
        state.apply_entry(entry)

    if state.lineup != FIXTURE["displayed_lineup"]:
        fail("replay_lineup",
             f"got {state.lineup}, expected {FIXTURE['displayed_lineup']}")
        return
    if state.substitution_count != 14:
        fail("replay_count",
             f"count after replay = {state.substitution_count}, expected 14")
        return
    ok("replay_yields_displayed_lineup_and_count_14")


def test_slot_rule_all_entries():
    """Check 2: every entry is legal under the slot rule."""
    state = MatchState(FIXTURE)
    for entry in FIXTURE["sub_history"]:
        try:
            state.apply_entry(entry)
        except ValueError as e:
            fail("slot_rule", str(e))
            return
    ok("all_14_entries_legal_under_slot_rule")


def test_a_never_appears():
    """Check 3: p_A never appears in sub_history."""
    for entry in FIXTURE["sub_history"]:
        if "p_A" in (entry["player_out"], entry["player_in"]):
            fail("a_never_appears",
                 f"p_A found at seq {entry['seq']}")
            return
    ok("p_A_never_appears")


def test_b_exactly_once_in_slot_2():
    """Check 4: p_B appears as player_in exactly once, in slot 2."""
    b_entries = [
        e for e in FIXTURE["sub_history"] if e["player_in"] == "p_B"
    ]
    if len(b_entries) != 1:
        fail("b_once_slot_2",
             f"p_B appears as player_in {len(b_entries)} time(s), expected 1")
        return
    if b_entries[0]["slot"] != 2:
        fail("b_once_slot_2",
             f"p_B entered at slot {b_entries[0]['slot']}, expected 2")
        return
    ok("p_B_appears_exactly_once_as_player_in_in_slot_2")


def test_double_confirm():
    """
    Check 5: two confirmations with expected_revision "fixture-v1" leave exactly
    one new record, substitution_count 15, 0 remaining.
    """
    # Build state at the displayed lineup (count 14, revision fixture-v1).
    state = MatchState(FIXTURE)
    for entry in FIXTURE["sub_history"]:
        state.apply_entry(entry)
    # State is now at count 14, revision still "fixture-v1" (no confirm yet).

    # First confirm: should succeed.
    try:
        result1 = state.confirm_swap(
            expected_revision="fixture-v1",
            slot=4,
            player_out="p_OUT",
            player_in="p_A",
        )
    except Exception as e:
        fail("double_confirm_first", f"first confirm raised: {e}")
        return

    if result1["substitution_count"] != 15:
        fail("double_confirm_first",
             f"count after first confirm = {result1['substitution_count']}, expected 15")
        return
    if result1["subs_remaining"] != 0:
        fail("double_confirm_first",
             f"remaining after first confirm = {result1['subs_remaining']}, expected 0")
        return
    if result1["history_length"] != 15:
        fail("double_confirm_first",
             f"history length = {result1['history_length']}, expected 15")
        return

    # Second confirm with same expected_revision: must raise RevisionMismatch.
    raised = False
    try:
        state.confirm_swap(
            expected_revision="fixture-v1",
            slot=4,
            player_out="p_OUT",
            player_in="p_A",
        )
    except RevisionMismatch:
        raised = True
    except Exception as e:
        fail("double_confirm_second", f"unexpected exception: {e}")
        return

    if not raised:
        fail("double_confirm_second",
             "second confirm did not raise RevisionMismatch")
        return

    # State must still reflect exactly one new record.
    if state.substitution_count != 15:
        fail("double_confirm_idempotent",
             f"count after second (rejected) confirm = {state.substitution_count}, expected 15")
        return
    if len(state.sub_history) != 15:
        fail("double_confirm_idempotent",
             f"history length after second confirm = {len(state.sub_history)}, expected 15")
        return

    ok("double_confirm_one_record_15_used_0_remaining")


def test_starter_wrong_slot_rejected():
    """
    Check 6: a starter attempting to re-enter a different slot is rejected.
    p_S1 starts in slot 1. After being subbed out, any attempt to re-enter
    via a different slot must raise ValueError with a slot-rule message.
    """
    state = MatchState(FIXTURE)
    # Apply only the entries needed to get p_S1 off court (entries 1-2 suffice:
    # entry 2 subs p_S1 out of slot 1 for p_SUB1).
    for entry in FIXTURE["sub_history"][:2]:
        state.apply_entry(entry)
    # p_S1 is now off court. Attempt to bring p_S1 back into slot 2 (wrong slot).
    bad_entry = {
        "seq": 99,
        "slot": 2,          # wrong: p_S1's original slot is 1
        "player_out": "p_B",
        "player_in": "p_S1",
    }
    raised = False
    try:
        state.apply_entry(bad_entry)
    except ValueError as e:
        if "Slot rule violation" in str(e) and "p_S1" in str(e):
            raised = True
        else:
            fail("starter_wrong_slot_rejected",
                 f"ValueError raised but message unexpected: {e}")
            return
    if not raised:
        fail("starter_wrong_slot_rejected",
             "p_S1 entering slot 2 was not rejected — slot rule not enforced for starters")
        return
    ok("starter_wrong_slot_rejected")


# ---------------------------------------------------------------------------
# Fixture-level eligibility check (Axel check 2)
# ---------------------------------------------------------------------------

def check_eligibility(state: MatchState, player_id: str,
                      proposed_slot: int) -> dict:
    """
    Derive eligibility from replayed history and current court state only.
    Does NOT consult bench.eligible_for_slot_4 or any pre-computed flag.

    Rules applied (contract §Six corrections, corrections 3–6):
      - Player must be off court.
      - Player must not have a slot-history conflict (original slot ≠ proposed slot).
      - Cap: substitution_count must be < substitution_cap.
      - Cap-cost note: when this sub would reach the cap, the outgoing player cannot return.

    Returns an EligibilityResult-shaped dict matching the TypeScript interface in the contract.
    sub_count_after and subs_remaining_after reflect a blocked move as unchanged counts.
    """
    on_court = set(state.lineup.values())
    cap = state.substitution_cap
    count = state.substitution_count

    # Cap check (checked before slot rule so the reason is accurate).
    if count >= cap:
        return {
            "player_id": player_id,
            "eligible": False,
            "reason": "cap_exceeded",
            "sub_count_after": count,
            "subs_remaining_after": 0,
        }

    # On-court check: player must be off court to enter.
    if player_id in on_court:
        return {
            "player_id": player_id,
            "eligible": False,
            "reason": "barred",          # already on court — cannot sub in
            "sub_count_after": count,
            "subs_remaining_after": cap - count,
        }

    # Slot-rule check: derive from _first_entry_slot (seeded from starting_lineup).
    if player_id in state._first_entry_slot:
        original_slot = state._first_entry_slot[player_id]
        if original_slot != proposed_slot:
            return {
                "player_id": player_id,
                "eligible": False,
                "reason": "wrong_slot_reentry",
                "sub_count_after": count,           # blocked — count unchanged
                "subs_remaining_after": cap - count,
            }

    # Legal entry — build result.
    count_after = count + 1
    remaining_after = cap - count_after
    result: dict = {
        "player_id": player_id,
        "eligible": True,
        "reason": "legal",
        "sub_count_after": count_after,
        "subs_remaining_after": remaining_after,
    }
    # Cap-cost note: if this sub reaches the cap, outgoing player cannot return.
    if count_after >= cap:
        result["cap_cost_note"] = (
            "After this substitution the cap is reached; "
            "the outgoing player cannot return by regular substitution this set."
        )
    return result


def test_eligibility_a_and_b():
    """
    Check 7 (Axel check 2): fixture-level eligibility for p_A and p_B proposing slot 4.
    Derived from replayed history and court state; bench.eligible_for_slot_4 not consulted.

    Expected (contract §Axel's acceptance checks, check 2 and 3):
      p_A: eligible=True, reason='legal', sub_count_after=15,
           subs_remaining_after=0, cap_cost_note non-empty.
      p_B: eligible=False, reason='wrong_slot_reentry',
           sub_count_after=14, subs_remaining_after=1.
    """
    state = MatchState(FIXTURE)
    for entry in FIXTURE["sub_history"]:
        state.apply_entry(entry)
    # State: count=14, cap=15, displayed_lineup in place.

    target_slot = FIXTURE["target_slot"]  # 4

    # --- p_A ---
    result_a = check_eligibility(state, "p_A", target_slot)

    if result_a.get("player_id") != "p_A":
        fail("eligibility_a_player_id",
             f"player_id={result_a.get('player_id')!r}, expected 'p_A'")
        return
    if result_a.get("eligible") is not True:
        fail("eligibility_a_eligible",
             f"eligible={result_a.get('eligible')!r}, expected True")
        return
    if result_a.get("reason") != "legal":
        fail("eligibility_a_reason",
             f"reason={result_a.get('reason')!r}, expected 'legal'")
        return
    if result_a.get("sub_count_after") != 15:
        fail("eligibility_a_sub_count_after",
             f"sub_count_after={result_a.get('sub_count_after')!r}, expected 15")
        return
    if result_a.get("subs_remaining_after") != 0:
        fail("eligibility_a_subs_remaining_after",
             f"subs_remaining_after={result_a.get('subs_remaining_after')!r}, expected 0")
        return
    cap_note = result_a.get("cap_cost_note", "")
    if not cap_note:
        fail("eligibility_a_cap_cost_note",
             "cap_cost_note is absent or empty, expected non-empty string")
        return

    # --- p_B ---
    result_b = check_eligibility(state, "p_B", target_slot)

    if result_b.get("player_id") != "p_B":
        fail("eligibility_b_player_id",
             f"player_id={result_b.get('player_id')!r}, expected 'p_B'")
        return
    if result_b.get("eligible") is not False:
        fail("eligibility_b_eligible",
             f"eligible={result_b.get('eligible')!r}, expected False")
        return
    if result_b.get("reason") != "wrong_slot_reentry":
        fail("eligibility_b_reason",
             f"reason={result_b.get('reason')!r}, expected 'wrong_slot_reentry'")
        return
    if result_b.get("sub_count_after") != 14:
        fail("eligibility_b_sub_count_after",
             f"sub_count_after={result_b.get('sub_count_after')!r}, expected 14")
        return
    if result_b.get("subs_remaining_after") != 1:
        fail("eligibility_b_subs_remaining_after",
             f"subs_remaining_after={result_b.get('subs_remaining_after')!r}, expected 1")
        return

    ok("eligibility_a_legal_cap_cost_note_present")
    ok("eligibility_b_wrong_slot_reentry_count_unchanged")


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    print("Court Phantom — contract v1 fixture checks")
    print("=" * 50)
    test_replay_yields_displayed_lineup()
    test_slot_rule_all_entries()
    test_a_never_appears()
    test_b_exactly_once_in_slot_2()
    test_double_confirm()
    test_starter_wrong_slot_rejected()
    test_eligibility_a_and_b()
    print("=" * 50)
    print(f"Results: {len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        print(f"FAILED: {', '.join(FAIL)}", file=sys.stderr)
        sys.exit(1)
    else:
        print("All checks passed.")
