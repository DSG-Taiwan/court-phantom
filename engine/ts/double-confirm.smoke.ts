/**
 * Double-confirm smoke test against the HUD engine module.
 * Verifies: first confirm succeeds at count 15; second with same revision throws;
 * count stays 15 and history length stays 15.
 */
import { MatchState, RevisionMismatchError } from "../../hud/src/engine/matchState";
import { FIXTURE_SNAPSHOT } from "../../hud/src/engine/fixture";

const ms = new MatchState(FIXTURE_SNAPSHOT);

// First confirm
const r1 = ms.confirmSwap({
  expected_revision: "fixture-v1",
  swap: { slot: 4, outgoing: "p_OUT", incoming: "p_A" },
});
console.log("First confirm:", r1);
if (r1.substitution_count !== 15) { console.error("FAIL count after first confirm:", r1.substitution_count); process.exit(1); }
if (r1.subs_remaining !== 0) { console.error("FAIL remaining after first confirm:", r1.subs_remaining); process.exit(1); }
if (r1.history_length !== 15) { console.error("FAIL history length after first confirm:", r1.history_length); process.exit(1); }

// Second confirm — same revision — must throw RevisionMismatchError
let threw = false;
try {
  ms.confirmSwap({
    expected_revision: "fixture-v1",
    swap: { slot: 4, outgoing: "p_OUT", incoming: "p_A" },
  });
} catch (e) {
  if (e instanceof RevisionMismatchError) {
    threw = true;
    console.log("Second confirm threw RevisionMismatchError (expected):", e.message);
  } else {
    console.error("FAIL unexpected error type:", e);
    process.exit(1);
  }
}

if (!threw) { console.error("FAIL: second confirm did not throw"); process.exit(1); }
if (ms.substitutionCount !== 15) { console.error("FAIL: count after second (rejected) confirm:", ms.substitutionCount); process.exit(1); }
if (ms.history.length !== 15) { console.error("FAIL: history length after second (rejected) confirm:", ms.history.length); process.exit(1); }

console.log("PASS  double_confirm_hud_engine: count=15, history=15, one new record");
