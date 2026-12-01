/**
 * Court Phantom — engine contract v1 TypeScript tests.
 *
 * Tests map directly to Axel's acceptance checks in COURT-PHANTOM-CONTRACT-V1.md:
 *   Check 1 — Hold appears exactly once in every result set.
 *   Check 2 — p_A: eligible, reason "legal", sub_count_after 15,
 *              subs_remaining_after 0, cap_cost_note non-empty.
 *   Check 3 — p_B proposing slot 4: eligible false, reason "wrong_slot_reentry",
 *              sub_count_after 14 (count unchanged on blocked move).
 *
 * Additional replay integrity checks (mirror fixture_test.py checks 1–4):
 *   R1 — Replay 14 entries yields displayed_lineup at count 14.
 *   R2 — Every entry is legal under the slot rule.
 *   R3 — p_A never appears in sub_history.
 *   R4 — p_B appears exactly once as player_in in slot 2.
 *
 * No test runner dependency — plain Node assertions; exits non-zero on failure.
 */

import { MatchState, checkEligibility, buildResultSet, RevisionMismatchError } from "./eligibility";
import { FIXTURE } from "./fixture_v1";
import type { EligibilityResult, HoldResult } from "./types";

// ---------------------------------------------------------------------------
// Minimal assertion harness
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;
const failures: string[] = [];

function ok(name: string): void {
  passed++;
  process.stdout.write(`  PASS  ${name}\n`);
}

function fail(name: string, detail: string): void {
  failed++;
  failures.push(name);
  process.stderr.write(`  FAIL  ${name}: ${detail}\n`);
}

function assert(name: string, condition: boolean, detail: string): void {
  condition ? ok(name) : fail(name, detail);
}

// ---------------------------------------------------------------------------
// Helper: build a MatchState at the displayed lineup (count 14)
// ---------------------------------------------------------------------------

function buildReplayedState(): MatchState {
  const state = new MatchState(FIXTURE);
  for (const entry of FIXTURE.sub_history) {
    state.applyEntry(entry);
  }
  return state;
}

// ---------------------------------------------------------------------------
// R1 — Replay yields displayed_lineup at count 14
// ---------------------------------------------------------------------------

function testReplayYieldsDisplayedLineup(): void {
  const state = new MatchState(FIXTURE);
  for (const entry of FIXTURE.sub_history) {
    state.applyEntry(entry);
  }
  const lineupMatch =
    JSON.stringify(state.lineup) ===
    JSON.stringify(FIXTURE.displayed_lineup);
  assert(
    "R1_replay_yields_displayed_lineup",
    lineupMatch,
    `got ${JSON.stringify(state.lineup)}, expected ${JSON.stringify(FIXTURE.displayed_lineup)}`
  );
  assert(
    "R1_replay_count_14",
    state.substitutionCount === 14,
    `count after replay = ${state.substitutionCount}, expected 14`
  );
}

// ---------------------------------------------------------------------------
// R2 — All 14 entries legal under slot rule
// ---------------------------------------------------------------------------

function testSlotRuleAllEntries(): void {
  const state = new MatchState(FIXTURE);
  for (const entry of FIXTURE.sub_history) {
    try {
      state.applyEntry(entry);
    } catch (e) {
      fail("R2_slot_rule_all_entries", String(e));
      return;
    }
  }
  ok("R2_all_14_entries_legal_under_slot_rule");
}

// ---------------------------------------------------------------------------
// R3 — p_A never appears in sub_history
// ---------------------------------------------------------------------------

function testANeverAppears(): void {
  const found = FIXTURE.sub_history.find(
    (e) => e.player_in === "p_A" || e.player_out === "p_A"
  );
  assert(
    "R3_p_A_never_appears",
    found === undefined,
    found ? `p_A found at seq ${found.seq}` : ""
  );
}

// ---------------------------------------------------------------------------
// R4 — p_B appears as player_in exactly once, in slot 2
// ---------------------------------------------------------------------------

function testBExactlyOnceInSlot2(): void {
  const bEntries = FIXTURE.sub_history.filter((e) => e.player_in === "p_B");
  if (bEntries.length !== 1) {
    fail(
      "R4_p_B_once_slot_2",
      `p_B appears as player_in ${bEntries.length} time(s), expected 1`
    );
    return;
  }
  assert(
    "R4_p_B_once_slot_2",
    bEntries[0].slot === 2,
    `p_B entered at slot ${bEntries[0].slot}, expected 2`
  );
}

// ---------------------------------------------------------------------------
// Axel check 1 — Hold appears exactly once in buildResultSet output
// ---------------------------------------------------------------------------

function testHoldAppearsExactlyOnce(): void {
  const state = buildReplayedState();
  const resultSet = buildResultSet(state, [
    { player_id: "p_A", proposed_slot: 4 },
    { player_id: "p_B", proposed_slot: 4 },
  ]);

  // resultSet is [HoldResult, ...EligibilityResult[]]
  const holdCount = resultSet.filter(
    (r): r is HoldResult => "action" in r && r.action === "hold"
  ).length;
  assert(
    "axel_check_1_hold_exactly_once",
    holdCount === 1,
    `Hold count = ${holdCount}, expected 1`
  );
  assert(
    "axel_check_1_hold_is_first",
    "action" in resultSet[0] && resultSet[0].action === "hold",
    "first element is not Hold"
  );
  assert(
    "axel_check_1_total_length_3",
    resultSet.length === 3,
    `result set length = ${resultSet.length}, expected 3 (1 Hold + 2 results)`
  );
}

// Same check on an empty candidate list — Hold must still be present.
function testHoldPresentOnEmptyCandidates(): void {
  const state = buildReplayedState();
  const resultSet = buildResultSet(state, []);
  assert(
    "axel_check_1_hold_present_empty_candidates",
    resultSet.length === 1 && "action" in resultSet[0] && resultSet[0].action === "hold",
    `result set = ${JSON.stringify(resultSet)}`
  );
}

// Same check on all-blocked result set.
function testHoldPresentAllBlocked(): void {
  const state = buildReplayedState();
  // Only blocked candidates.
  const resultSet = buildResultSet(state, [
    { player_id: "p_B", proposed_slot: 4 },
  ]);
  const hold = resultSet[0];
  assert(
    "axel_check_1_hold_present_all_blocked",
    "action" in hold && hold.action === "hold",
    `first element = ${JSON.stringify(hold)}`
  );
  const eligible = (resultSet[1] as EligibilityResult).eligible;
  assert(
    "axel_check_1_all_blocked_b_ineligible",
    eligible === false,
    `p_B eligible = ${eligible}, expected false`
  );
}

// ---------------------------------------------------------------------------
// Axel check 2 — p_A: eligible, legal, count 15, remaining 0, cap_cost_note
// ---------------------------------------------------------------------------

function testEligibilityA(): void {
  const state = buildReplayedState();
  const result = checkEligibility(state, "p_A", 4);

  assert("axel_check_2_a_player_id",   result.player_id === "p_A",     `player_id=${result.player_id}`);
  assert("axel_check_2_a_eligible",    result.eligible === true,        `eligible=${result.eligible}`);
  assert("axel_check_2_a_reason",      result.reason === "legal",       `reason=${result.reason}`);
  assert("axel_check_2_a_count_after", result.sub_count_after === 15,   `sub_count_after=${result.sub_count_after}`);
  assert("axel_check_2_a_remaining",   result.subs_remaining_after === 0, `subs_remaining_after=${result.subs_remaining_after}`);
  assert(
    "axel_check_2_a_cap_cost_note",
    typeof result.cap_cost_note === "string" && result.cap_cost_note.length > 0,
    `cap_cost_note=${JSON.stringify(result.cap_cost_note)}`
  );
}

// ---------------------------------------------------------------------------
// Axel check 3 — p_B proposing slot 4: blocked, wrong_slot_reentry, count 14
// ---------------------------------------------------------------------------

function testEligibilityB(): void {
  const state = buildReplayedState();
  const result = checkEligibility(state, "p_B", 4);

  assert("axel_check_3_b_player_id",    result.player_id === "p_B",             `player_id=${result.player_id}`);
  assert("axel_check_3_b_eligible",     result.eligible === false,               `eligible=${result.eligible}`);
  assert("axel_check_3_b_reason",       result.reason === "wrong_slot_reentry",  `reason=${result.reason}`);
  assert("axel_check_3_b_count_after",  result.sub_count_after === 14,           `sub_count_after=${result.sub_count_after}`);
  assert("axel_check_3_b_remaining",    result.subs_remaining_after === 1,       `subs_remaining_after=${result.subs_remaining_after}`);
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

process.stdout.write("Court Phantom — engine contract v1 TypeScript checks\n");
process.stdout.write("=".repeat(55) + "\n");

testReplayYieldsDisplayedLineup();
testSlotRuleAllEntries();
testANeverAppears();
testBExactlyOnceInSlot2();
testHoldAppearsExactlyOnce();
testHoldPresentOnEmptyCandidates();
testHoldPresentAllBlocked();
testEligibilityA();
testEligibilityB();

process.stdout.write("=".repeat(55) + "\n");
process.stdout.write(`Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.stderr.write(`FAILED: ${failures.join(", ")}\n`);
  process.exit(1);
} else {
  process.stdout.write("All checks passed.\n");
}
