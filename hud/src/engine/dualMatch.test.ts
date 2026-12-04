/**
 * Court Phantom — dual-match: slot-specific eligibility for all four bench players,
 * separate sub counts, read-only previews, and spending Midnight Mob's sub.
 */
import { describe, it, expect } from "vitest";
import { DualMatchState, type BenchCandidate } from "./dualMatch";
import { MatchState } from "./matchState";
import { confirmSwapCore } from "./confirmSwapCore";
import {
  HOME_SNAPSHOT, AWAY_SNAPSHOT, HOME_BENCH_CANDIDATES, AWAY_BENCH_CANDIDATES,
} from "./fixture2";

const make = () => new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT);
const swaps = (panel: ReturnType<DualMatchState["buildBenchPanel"]>) =>
  panel.results.filter((r) => r.action === "swap") as any[];
const hc = HOME_BENCH_CANDIDATES as BenchCandidate[];
const ac = AWAY_BENCH_CANDIDATES as BenchCandidate[];

describe("both histories replay to their displayed lineups", () => {
  for (const [name, snap, count] of [["home", HOME_SNAPSHOT, 14], ["away", AWAY_SNAPSHOT, 11]] as const) {
    it(`${name}: ${count} entries from the starting lineup give the displayed lineup`, () => {
      const ms = new MatchState({ ...snap, lineup: snap.startingLineup, substitutionCount: 0, history: [] });
      for (const e of snap.history) ms.applyEntry(e);
      expect(ms.lineup).toEqual(snap.lineup);
      expect(ms.substitutionCount).toBe(count);
      expect(snap.history).toHaveLength(count);
    });
  }
});

describe("slot-specific eligibility, from the shared engine", () => {
  it("our slot 4: A legal (15 used, 0 left, cost note), B blocked wrong_slot_reentry with the count unchanged", () => {
    const panel = make().buildBenchPanel("home", 4, hc);
    const a = swaps(panel).find((r) => r.player_id === "p_A");
    const b = swaps(panel).find((r) => r.player_id === "p_B");
    expect(a).toMatchObject({ eligible: true, reason: "legal", sub_count_after: 15, subs_remaining_after: 0 });
    expect(a.cap_cost_note).toBeTruthy();
    expect(b).toMatchObject({ eligible: false, reason: "wrong_slot_reentry", sub_count_after: 14, subs_remaining_after: 1 });
    expect(panel.results.filter((r) => r.action === "hold")).toHaveLength(1);
    expect(panel.outgoing).toBe("p_OUT");
  });
  it("our slot 2: B is legal there (his only slot), replacing the current setter", () => {
    const panel = make().buildBenchPanel("home", 2, hc);
    expect(panel.outgoing).toBe("p_S2");
    expect(swaps(panel)).toHaveLength(1);
    expect(swaps(panel)[0]).toMatchObject({ player_id: "p_B", eligible: true, sub_count_after: 15, subs_remaining_after: 0 });
  });
  it("a slot with no bench option still returns exactly one Hold", () => {
    const panel = make().buildBenchPanel("home", 5, hc);
    expect(swaps(panel)).toHaveLength(0);
    expect(panel.results.filter((r) => r.action === "hold")).toHaveLength(1);
  });
  it("Mob slot 4: Nakamura legal, Vega blocked wrong_slot_reentry. Mob slot 6: Vega legal", () => {
    const d = make();
    const p4 = d.buildBenchPanel("away", 4, ac);
    expect(swaps(p4).find((r) => r.player_id === "o_HIT")).toMatchObject({ eligible: true, sub_count_after: 12, subs_remaining_after: 3 });
    expect(swaps(p4).find((r) => r.player_id === "o_DEF")).toMatchObject({ eligible: false, reason: "wrong_slot_reentry", sub_count_after: 11 });
    const p6 = d.buildBenchPanel("away", 6, ac);
    expect(p6.outgoing).toBe("o_S6");
    expect(swaps(p6)[0]).toMatchObject({ player_id: "o_DEF", eligible: true, sub_count_after: 12 });
  });
  it("the two teams keep separate sub counts", () => {
    const d = make();
    expect(d.getSnapshot("home").substitutionCount).toBe(14);
    expect(d.getSnapshot("away").substitutionCount).toBe(11);
  });
});

describe("previews are read-only", () => {
  it("previewing any of the four subs changes neither team", () => {
    const d = make();
    const h0 = JSON.stringify(d.getSnapshot("home")), a0 = JSON.stringify(d.getSnapshot("away"));
    expect(d.previewSwap("home", "p_A", 4, "p_OUT").projectedLineup[4]).toBe("p_A");
    expect(d.previewSwap("home", "p_B", 2, "p_S2").projectedLineup[2]).toBe("p_B");
    expect(d.previewSwap("away", "o_HIT", 4, "o_S4").projectedLineup[4]).toBe("o_HIT");
    expect(d.previewSwap("away", "o_DEF", 6, "o_S6").projectedCount).toBe(12);
    expect(JSON.stringify(d.getSnapshot("home"))).toBe(h0);
    expect(JSON.stringify(d.getSnapshot("away"))).toBe(a0);
  });
});

describe("spending subs", () => {
  it("Mob's sub spends Mob's count only. Our lineup, count, revision and history do not move", () => {
    const d = make();
    const home0 = JSON.stringify(d.getSnapshot("home"));
    const r = d.commitAwaySwap(6, "o_S6", "o_DEF");
    expect(r).toMatchObject({ substitution_count: 12, subs_remaining: 3 });
    expect(d.getSnapshot("away").lineup[6]).toBe("o_DEF");
    expect(d.getSnapshot("away").history).toHaveLength(12);
    expect(JSON.stringify(d.getSnapshot("home"))).toBe(home0);
  });
  it("replay restores Mob's starting snapshot, so replaying cannot charge it twice", () => {
    const d = make();
    d.commitAwaySwap(6, "o_S6", "o_DEF");
    d.resetAway();
    expect(d.getSnapshot("away").substitutionCount).toBe(11);
    d.commitAwaySwap(6, "o_S6", "o_DEF");
    expect(d.getSnapshot("away").substitutionCount).toBe(12);
    expect(d.getSnapshot("home").substitutionCount).toBe(14);
  });
  it("Passer B can be committed at slot 2, and then A is out of subs", async () => {
    const d = make();
    const ms = d.getHomeLiveState();
    const saved: unknown[] = [];
    const r = await confirmSwapCore(ms, HOME_SNAPSHOT, ms.revision, "p_B", async (p) => { saved.push(p); }, 2);
    expect(r).toMatchObject({ substitution_count: 15, subs_remaining: 0, history_length: 15 });
    expect(ms.lineup[2]).toBe("p_B");
    expect(ms.lineup[4]).toBe("p_OUT");
    expect(saved).toHaveLength(1);
    const a = swaps(d.buildBenchPanel("home", 4, hc)).find((x) => x.player_id === "p_A");
    expect(a).toMatchObject({ eligible: false, reason: "cap_exceeded" });
  });
  it("a failed save leaves the live lineup alone", async () => {
    const d = make();
    const ms = d.getHomeLiveState();
    await expect(confirmSwapCore(ms, HOME_SNAPSHOT, ms.revision, "p_B", async () => { throw new Error("quota"); }, 2)).rejects.toThrow("quota");
    expect(ms.lineup[2]).toBe("p_S2");
    expect(ms.substitutionCount).toBe(14);
  });
});
