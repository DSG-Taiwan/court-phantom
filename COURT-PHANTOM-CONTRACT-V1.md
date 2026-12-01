# Court Phantom — Engine Contract v1

**Date:** 2026-11-30  
**Authors:** Axel (HUD/contract), Eddie (engine/fixture)  
**Status:** Pending Axel review. Eddie's side complete; Axel has not yet signed this final version. No engine code shipped until both sides have signed.

---

## Rules profile

NCAA Women's Volleyball, Division I.  
Source: Rules and Interpretations 2026 and 2027.

---

## Six corrections — final dispositions

| # | Topic | Final rule |
|---|-------|-----------|
| 1 | Request timing | After a completed rally or before set start. Replayed rallies excluded except injury (Rule 11.3.3.1, 11.3.5.1). |
| 2 | Consecutive requests | No second request until after the next completed rally or a timeout (Rule 11.3.3.2.6). Tracked separately from the repeat-confirm guard. |
| 3 | Passer A eligibility | Off court, not libero this set, not barred, and either new to the set or returning to their original service-order slot. All four required. |
| 4 | Passer B block reason | B played legally in their original slot (slot 2) earlier. The block is triggered only by the proposed entry into a different slot (slot 4). Reason: `wrong_slot_reentry`. |
| 5 | Libero slot guard | No libero currently replacing the player in the target slot. MVP fixture is seeded libero-free; assumption documented. |
| 6 | Cap-cost display | At 14 of 15, entering A brings the count to 15 and the outgoing player cannot return by regular substitution that set. Swap preview surfaces this cost. |

---

## Seeded fixture

```
match_revision: "fixture-v1"
context: regular_season
profile: ncaa_women_di

substitution_count: 14        // used before this swap
substitution_cap: 15

// Service order: slots 1–6, rotation offset 0 (slot 1 is current server)
lineup:
  slot_1: { player: "p_S1",  on_court: true,  role: starter }
  slot_2: { player: "p_S2",  on_court: true,  role: starter }
  slot_3: { player: "p_S3",  on_court: true,  role: starter }
  slot_4: { player: "p_OUT", on_court: true,  role: starter }   // target slot
  slot_5: { player: "p_S5",  on_court: true,  role: starter }
  slot_6: { player: "p_S6",  on_court: true,  role: starter }

// Bench (players off court relevant to the proposed swap)
bench:
  - id: "p_A"
    name: "Passer A"
    service_order_slot_history: []        // no entries this set — eligible for slot 4
    eligible_for_slot_4: true

  - id: "p_B"
    name: "Passer B"
    service_order_slot_history: [2]       // played legally in slot 2 (entry 1)
    eligible_for_slot_4: false            // proposed slot 4 ≠ slot 2 → wrong_slot_reentry

libero_in_target_slot: false
target_slot: 4

request_timing: dead_ball_after_completed_rally
consecutive_request_pending: false

seeded_projections:
  win_probability_with_A: 0.72             // fixture projection — not a model output
  win_probability_without_swap: 0.54       // fixture projection — not a model output
  rotation_cost_note: "After this sub, outgoing player cannot return this set."
```

**Post-swap state (legal path, A enters):** substitution_count becomes 15, zero remaining.

---

## Substitution history — 14-entry replayable log

Each entry is one substitution request. Replaying entries 1–14 from the starting lineup (all 6 starters on court, count 0) must yield exactly the displayed lineup and count 14. Bench players named for every entry.

| Seq | Slot | Player out | Player in | Bench after (off-court) |
|-----|------|------------|-----------|------------------------|
| 1   | 2    | p_S2       | p_B       | p_S2, p_SUB1…p_SUB6, p_A |
| 2   | 1    | p_S1       | p_SUB1    | p_S2, p_S1, p_SUB2…p_SUB6, p_A |
| 3   | 5    | p_S5       | p_SUB2    | p_S2, p_S1, p_S5, p_SUB3…p_SUB6, p_A |
| 4   | 3    | p_S3       | p_SUB3    | p_S2, p_S1, p_S5, p_S3, p_SUB4…p_SUB6, p_A |
| 5   | 2    | p_B        | p_S2      | p_B, p_S1, p_S5, p_S3, p_SUB4…p_SUB6, p_A |
| 6   | 5    | p_SUB2     | p_S5      | p_B, p_S1, p_SUB2, p_S3, p_SUB4…p_SUB6, p_A |
| 7   | 1    | p_SUB1     | p_S1      | p_B, p_SUB1, p_SUB2, p_S3, p_SUB4…p_SUB6, p_A |
| 8   | 6    | p_S6       | p_SUB4    | p_B, p_SUB1, p_SUB2, p_S3, p_S6, p_SUB5, p_SUB6, p_A |
| 9   | 3    | p_SUB3     | p_S3      | p_B, p_SUB1, p_SUB2, p_SUB3, p_S6, p_SUB5, p_SUB6, p_A |
| 10  | 5    | p_S5       | p_SUB5    | p_B, p_SUB1, p_SUB2, p_SUB3, p_S6, p_S5, p_SUB6, p_A |
| 11  | 6    | p_SUB4     | p_S6      | p_B, p_SUB1, p_SUB2, p_SUB3, p_SUB4, p_S5, p_SUB6, p_A |
| 12  | 5    | p_SUB5     | p_S5      | p_B, p_SUB1, p_SUB2, p_SUB3, p_SUB4, p_SUB5, p_SUB6, p_A |
| 13  | 2    | p_S2       | p_SUB6    | p_B, p_SUB1, p_SUB2, p_SUB3, p_SUB4, p_SUB5, p_S2, p_A |
| 14  | 2    | p_SUB6     | p_S2      | p_B, p_SUB1, p_SUB2, p_SUB3, p_SUB4, p_SUB5, p_SUB6, p_A |

**Slot distribution:** slot 1 → 2 entries, slot 2 → 4 entries (including B's one entry), slot 3 → 2 entries, slot 4 → 0 entries, slot 5 → 4 entries, slot 6 → 2 entries.  
**p_A:** 0 entries this set.  
**p_B:** 1 entry this set (entry 1, slot 2, as player_in).  
**p_OUT:** 0 entries this set (original starter, never substituted out).

---

## Displayed lineup (after entry 14)

| Slot | Player | On court |
|------|--------|----------|
| 1    | p_S1   | yes |
| 2    | p_S2   | yes |
| 3    | p_S3   | yes |
| 4    | p_OUT  | yes (target) |
| 5    | p_S5   | yes |
| 6    | p_S6   | yes |

Rotation offset: 0.

---

## Eligibility response shape

```typescript
interface EligibilityResult {
  player_id: string;
  eligible: boolean;
  reason: EligibilityReason;
  sub_count_after: number;
  subs_remaining_after: number;
  cap_cost_note?: string;
}

type EligibilityReason =
  | "legal"
  | "wrong_slot_reentry"
  | "libero_conflict"
  | "cap_exceeded"
  | "consecutive_request_blocked"
  | "invalid_timing"
  | "barred";
```

## Hold and blocked-move result definitions

```typescript
// Hold — always present in every result set
interface HoldResult {
  action: "hold";
  eligible: true;
  reason: "legal";
}

// Blocked move example (passer B proposing slot 4)
{
  player_id: "p_B",
  eligible: false,
  reason: "wrong_slot_reentry",
  sub_count_after: 14,       // count does not change on a blocked move
  subs_remaining_after: 1
}
```

---

## Repeat-confirm (atomic-save) contract

The engine verifies the proposed swap against `expected_revision` on confirmation. The revision check, the lineup save, the count increment, and the history append happen in the same transaction. If the match state has already advanced past `fixture-v1`, a second confirmation call with `expected_revision: "fixture-v1"` is rejected as stale and the count remains 15.

**Idempotency check:** call confirm twice with `expected_revision: "fixture-v1"`.  
- First call: count goes from 14 → 15; revision advances; history gains one record.  
- Second call: revision-mismatch error; count stays 15; history unchanged.  
- Net result: exactly one new saved substitution, 15 used, 0 remaining.

**Persistence note:** the transaction atomicity described above is the contract. The reference implementation in `engine/fixture_test.py` uses an in-memory store. The real IndexedDB transaction is not yet verified; that belongs to the Kiro offline lane.

---

## Verification scope and known gaps

The following items are **not verified** by the fixture replay or the contract tests, and remain open until their respective lanes close them.

| # | Item | Why unverified | Owner |
|---|------|---------------|-------|
| V1 | Request timing between entries | The replay log has no rally or timeout markers; it verifies lineup and slot history only, not that each request occurred after a completed rally or before set start. | Rules / Eddie |
| V2 | IndexedDB transaction atomicity | The reference implementation uses an in-memory store. The real IndexedDB write path (revision check + lineup save + count increment + history append in one transaction) is untested. | Kiro offline lane |
| V3 | Live statistical-device use | Whether live swap recommendations qualify as "statistical use" under Rule 6.1.5.2 is not settled by the rulebook text. | Rules |

**MVP assumption — libero-free target slot (correction 5):** the fixture seeds `libero_in_target_slot: false`. The libero slot guard (no libero currently occupying or replacing the player in the target slot) is a required eligibility condition under the full rules but is not exercised by any fixture entry. This assumption is explicit and scoped to the MVP; it must be lifted before the libero lane ships.

---

## Axel's acceptance checks

1. Hold result present in every result set.
2. Passer A: `eligible === true`, `reason === "legal"`, `sub_count_after === 15`, `subs_remaining_after === 0`, `cap_cost_note` non-empty.
3. Passer B proposing slot 4: `eligible === false`, `reason === "wrong_slot_reentry"`, `sub_count_after === 14`.
4. Second confirm with same `expected_revision`: returns error, count stays 15.

---

## Eddie's sign-off

Fixture is internally consistent: replaying all 14 entries from the starting lineup yields the displayed lineup with count 14 and zero slot-4 entries, A never appearing, and B appearing once in slot 2 as player_in. The seeded projections are fixture projections, not model outputs. The slot-rule check covers all 14 entries. This document is submitted for Axel's review and signature; it is not yet agreed.
