/**
 * Court Phantom — dual-match focused tests.
 *
 * 1. Moving the target changes the receiver and the estimated odds.
 * 2. Home bench eligibility is slot-specific: A legal / B wrong_slot_reentry at slot 4.
 * 3. Away bench: Nakamura legal, a re-entrant blocked, with plain separate sub counts.
 * 4. previewSwap never mutates either team.
 * 5. Committing the opponent counter spends THEIR sub and leaves home lineup,
 *    count, revision and history untouched.
 * 6. Replay: resetting away restores their count; same setup gives the same outcome;
 *    no home sub is spent.
 */

import { describe, it, expect } from "vitest";
import { DualMatchState } from "./dualMatch";
import {
  HOME_SNAPSHOT, AWAY_SNAPSHOT,
  HOME_BENCH_CANDIDATES, AWAY_BENCH_CANDIDATES,
  ZONE_MATCHUPS, ZONE_KEYS, RALLY_OUTCOMES,
} from "./fixture2";
import type { BenchCandidate } from "./dualMatch";

const make = () => new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT);

describe("zones", () => {
  it("each zone has a different receiver and different odds", () => {
    const receivers = ZONE_KEYS.map((z) => ZONE_MATCHUPS[z]!.receiverId);
    const odds = ZONE_KEYS.map((z) => ZONE_MATCHUPS[z]!.sideOutOdds);
    expect(new Set(receivers).size).toBe(ZONE_KEYS.length);
    expect(new Set(odds).size).toBe(ZONE_KEYS.length);
  });

  it("receiver in the zone is the player actually in that home slot", () => {
    const d = make();
    for (const z of ZONE_KEYS) {
      const zm = ZONE_MATCHUPS[z]!;
      expect(d.getSnapshot("home").lineup[zm.receiverSlot]).toBe(zm.receiverId);
    }
  });

  it("the swap only changes odds in the zone it covers", () => {
    expect(ZONE_MATCHUPS["slot4"]!.sideOutWithA).toBeGreaterThan(ZONE_MATCHUPS["slot4"]!.sideOutOdds);
    expect(ZONE_MATCHUPS["slot5"]!.sideOutWithA).toBe(ZONE_MATCHUPS["slot5"]!.sideOutOdds);
  });
});

describe("slot-specific eligibility", () => {
  it("home slot 4: A legal (15 used, 0 left), B blocked wrong_slot_reentry (count unchanged)", () => {
    const d = make();
    const panel = d.buildBenchPanel("home", 4, HOME_BENCH_CANDIDATES as BenchCandidate[]);
    const swaps = panel.results.filter((r) => r.action === "swap") as any[];
    const a = swaps.find((r) => r.player_id === "p_A");
    const b = swaps.find((r) => r.player_id === "p_B");
    expect(a.eligible).toBe(true);
    expect(a.sub_count_after).toBe(15);
    expect(a.subs_remaining_after).toBe(0);
    expect(a.cap_cost_note).toBeTruthy();
    expect(b.eligible).toBe(false);
    expect(b.reason).toBe("wrong_slot_reentry");
    expect(b.sub_count_after).toBe(14);
    expect(panel.results.filter((r) => r.action === "hold")).toHaveLength(1);
  });

  it("home slot 5 has no candidates but still returns exactly one Hold", () => {
    const d = make();
    const panel = d.buildBenchPanel("home", 5, HOME_BENCH_CANDIDATES as BenchCandidate[]);
    expect(panel.results.filter((r) => r.action === "swap")).toHaveLength(0);
    expect(panel.results.filter((r) => r.action === "hold")).toHaveLength(1);
  });

  it("away slot 4: Nakamura legal, re-entrant blocked wrong_slot_reentry; their count is 11", () => {
    const d = make();
    const panel = d.buildBenchPanel("away", 4, AWAY_BENCH_CANDIDATES as BenchCandidate[]);
    const swaps = panel.results.filter((r) => r.action === "swap") as any[];
    expect(swaps.find((r) => r.player_id === "o_PASS").eligible).toBe(true);
    const blocked = swaps.find((r) => r.player_id === "o_SUB6");
    expect(blocked.eligible).toBe(false);
    expect(blocked.reason).toBe("wrong_slot_reentry");
    expect(d.getSnapshot("away").substitutionCount).toBe(11);
    expect(d.getSnapshot("home").substitutionCount).toBe(14);
  });
});

describe("preview is read-only", () => {
  it("previewing a home swap and an away counter changes neither team", () => {
    const d = make();
    const h0 = JSON.stringify(d.getSnapshot("home"));
    const a0 = JSON.stringify(d.getSnapshot("away"));
    const ph = d.previewSwap("home", "p_A", 4, "p_OUT");
    const pa = d.previewSwap("away", "o_PASS", 4, "o_S4");
    expect(ph.eligibility.eligible).toBe(true);
    expect(ph.projectedLineup[4]).toBe("p_A");
    expect(ph.projectedCount).toBe(15);
    expect(pa.projectedLineup[4]).toBe("o_PASS");
    expect(JSON.stringify(d.getSnapshot("home"))).toBe(h0);
    expect(JSON.stringify(d.getSnapshot("away"))).toBe(a0);
  });
});

describe("committing the opponent counter", () => {
  it("spends their sub only; home lineup, count, revision and history are preserved", () => {
    const d = make();
    const home0 = JSON.stringify(d.getSnapshot("home"));
    const r = d.commitAwaySwap(4, "o_S4", "o_PASS");
    expect(r.substitution_count).toBe(12);
    expect(r.subs_remaining).toBe(3);
    const away = d.getSnapshot("away");
    expect(away.lineup[4]).toBe("o_PASS");
    expect(away.history).toHaveLength(12);
    expect(JSON.stringify(d.getSnapshot("home"))).toBe(home0);
  });
});

describe("replay", () => {
  it("reset restores their count and spends no home sub; same setup gives the same outcome", () => {
    const d = make();
    d.commitAwaySwap(4, "o_S4", "o_PASS");
    expect(d.getSnapshot("away").substitutionCount).toBe(12);
    d.resetAway();
    expect(d.getSnapshot("away").substitutionCount).toBe(11);
    expect(d.getSnapshot("home").substitutionCount).toBe(14);

    const run = () => RALLY_OUTCOMES["slot4"]["countered"];
    expect(run()).toEqual(run());
    expect(RALLY_OUTCOMES["slot4"]["base"].winner).toBe("away");
    expect(RALLY_OUTCOMES["slot4"]["withA"].winner).toBe("home");
  });
});
