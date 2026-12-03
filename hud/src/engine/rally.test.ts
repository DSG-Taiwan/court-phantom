/**
 * Court Phantom — rally model tests.
 *  1. Hold + opponent counter is its own state and never reuses the swapped result.
 *  2. Same setup gives an identical plan every time (verdict, jitter, sparks).
 *  3. Finish is tied to the verdict: we win -> save, they win -> impact.
 *  4. Score is derived, so a replay cannot award the point twice.
 *  5. The ball leaves the server, lands on the receiver, and the final static frame
 *     (reduced motion) equals the last animated frame.
 */
import { describe, it, expect } from "vitest";
import { LINEUP_STATES, ZONE_KEYS, ZONE_MATCHUPS, RALLY_OUTCOMES } from "./fixture2";
import { lineupStateOf, planRally, oddsFor, scoreAfter, SCORE_BASE } from "./rally";
import { viewAt, stageAt, T_WINDUP, T_FLIGHT, T_REACT, T_TOTAL } from "./rallyView";

describe("lineup state", () => {
  it("maps every swap/counter combination to a distinct state", () => {
    expect(lineupStateOf(false, false)).toBe("base");
    expect(lineupStateOf(true, false)).toBe("withA");
    expect(lineupStateOf(false, true)).toBe("heldCountered");
    expect(lineupStateOf(true, true)).toBe("countered");
  });

  it("Hold + counter does not reuse the home-swapped result", () => {
    for (const z of ZONE_KEYS) {
      const held = planRally(z, lineupStateOf(false, true), "x");
      const swapped = planRally(z, lineupStateOf(true, true), "x");
      const swapOnly = planRally(z, lineupStateOf(true, false), "x");
      expect(held.state).toBe("heldCountered");
      expect(held.description).not.toBe(swapped.description);
      expect(held.description).not.toBe(swapOnly.description);
    }
    // In the swap zone the difference is the whole point: swap alone wins, hold + counter loses.
    expect(planRally("slot4", "withA", "x").winner).toBe("home");
    expect(planRally("slot4", "heldCountered", "x").winner).toBe("away");
    expect(oddsFor("slot4", "heldCountered")).toBeLessThan(oddsFor("slot4", "base"));
    expect(oddsFor("slot4", "heldCountered")).toBeLessThan(oddsFor("slot4", "withA"));
  });

  it("every zone has a verdict and odds for every state", () => {
    for (const z of ZONE_KEYS) for (const s of LINEUP_STATES) {
      expect(RALLY_OUTCOMES[z][s].description.length).toBeGreaterThan(10);
      expect(oddsFor(z, s)).toBeGreaterThan(0);
      expect(oddsFor(z, s)).toBeLessThan(1);
    }
  });

  it("zones still differ in receiver and odds", () => {
    expect(new Set(ZONE_KEYS.map((z) => ZONE_MATCHUPS[z].receiverId)).size).toBe(3);
    expect(new Set(ZONE_KEYS.map((z) => oddsFor(z, "base"))).size).toBe(3);
  });
});

describe("seeded determinism", () => {
  it("planning the same setup twice is identical, down to the seeded jitter", () => {
    for (const z of ZONE_KEYS) for (const s of LINEUP_STATES) {
      expect(planRally(z, s, "Casey OUT")).toEqual(planRally(z, s, "Casey OUT"));
    }
  });
  it("different setups use different seeds", () => {
    expect(planRally("slot4", "base", "x").seed).not.toBe(planRally("slot4", "withA", "x").seed);
  });
});

describe("finish is tied to the verdict", () => {
  it("save when we win, impact when they win, for every zone and state", () => {
    for (const z of ZONE_KEYS) for (const s of LINEUP_STATES) {
      const p = planRally(z, s, "x");
      expect(p.finish).toBe(p.winner === "home" ? "save" : "impact");
    }
  });
});

describe("score is derived, never accumulated", () => {
  it("awards exactly one point, and recomputing gives the same score", () => {
    const a = scoreAfter(SCORE_BASE, "away");
    expect(a).toEqual({ home: 12, away: 12 });
    expect(scoreAfter(SCORE_BASE, "away")).toEqual(a);     // replay: same base, same result
    expect(scoreAfter(SCORE_BASE, "home")).toEqual({ home: 13, away: 11 });
    expect(SCORE_BASE).toEqual({ home: 12, away: 11 });     // base untouched
  });
});

describe("ball path", () => {
  const server = { x: 283, y: 193 };
  const recv = { x: 56, y: 287 };
  const setter = { x: 170, y: 287 };

  it("stages follow the timeline", () => {
    expect(stageAt(null)).toBe("idle");
    expect(stageAt(0)).toBe("windup");
    expect(stageAt(T_WINDUP)).toBe("flight");
    expect(stageAt(T_WINDUP + T_FLIGHT)).toBe("react");
    expect(stageAt(T_TOTAL)).toBe("done");
  });

  it("starts at the server and lands on the receiver", () => {
    const plan = planRally("slot4", "base", "x");
    const start = viewAt(plan, T_WINDUP, server, recv, setter);
    expect(Math.hypot(start.ball.x - server.x, start.ball.y - server.y)).toBeLessThan(1);
    const end = viewAt(plan, T_WINDUP + T_FLIGHT, server, recv, setter);
    expect(end.flightP).toBeCloseTo(1, 5);
    expect(end.landing.x).toBe(recv.x + plan.landing.dx);
    expect(Math.hypot(end.shadow.x - end.landing.x, end.shadow.y - end.landing.y)).toBeLessThan(1);
  });

  it("flight moves monotonically from server toward receiver", () => {
    const plan = planRally("slot4", "base", "x");
    let prev = -1;
    for (let t = T_WINDUP; t <= T_WINDUP + T_FLIGHT; t += 50) {
      const v = viewAt(plan, t, server, recv, setter);
      expect(v.flightP).toBeGreaterThanOrEqual(prev);
      prev = v.flightP;
    }
    expect(prev).toBeCloseTo(1, 5);
  });

  it("receiver braces in flight, then saves or takes the impact per verdict", () => {
    const save = planRally("slot4", "withA", "x");
    const hit = planRally("slot4", "base", "x");
    expect(viewAt(save, T_WINDUP + 500, server, recv, setter).receiverPose).toBe("brace");
    expect(viewAt(save, T_WINDUP + T_FLIGHT + 300, server, recv, setter).receiverPose).toBe("save");
    expect(viewAt(hit, T_WINDUP + T_FLIGHT + 300, server, recv, setter).receiverPose).toBe("impact");
  });

  it("the reduced-motion static frame is the final animated frame", () => {
    for (const s of LINEUP_STATES) {
      const plan = planRally("slot4", s, "x");
      const last = viewAt(plan, T_TOTAL, server, recv, setter);
      const nearEnd = viewAt(plan, T_TOTAL - 1, server, recv, setter);
      expect(last.stage).toBe("done");
      expect(last.receiverPose).toBe(nearEnd.receiverPose);
      expect(last.fxQ).toBe(1);
      expect(Math.hypot(last.ball.x - nearEnd.ball.x, last.ball.y - nearEnd.ball.y)).toBeLessThan(3);
    }
  });

  it("the same plan and time give an identical view", () => {
    const plan = planRally("slot4", "countered", "x");
    expect(viewAt(plan, 1234, server, recv, setter)).toEqual(viewAt(plan, 1234, server, recv, setter));
    void T_REACT;
  });
});
