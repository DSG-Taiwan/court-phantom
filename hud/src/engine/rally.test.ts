/**
 * Court Phantom — rally model, bench roles, Mob AI, sub cards and geometry.
 */
import { describe, it, expect } from "vitest";
import { profile, RATINGS, BENCH_INFO, type Lineup } from "./roster";
import { resolve, diceFor, winChance, ZONE_KEYS, seedForPossession, type Setup, type ZoneKey } from "./rallySim";
import { applySwap, chooseMobSub, describeSub } from "./bench";
import { planRally, scoreAfter, SCORE_BASE } from "./rally";
import { buildLegs, viewAt, totalTime, landTime, reboundStreak, stageOf, T_WINDUP } from "./rallyView";
import { serviceSpot, behindEndLine, cell, feet, COURT_TOP, COURT_BOTTOM, COL_W } from "./geometry";
import { AWAY_SNAPSHOT, HOME_SNAPSHOT_LINEUP } from "./fixtureLineups";

const H = HOME_SNAPSHOT_LINEUP;
const A = AWAY_SNAPSHOT.lineup as Lineup;
const won = (serving: "home" | "away", zone: ZoneKey, h: Lineup, a: Lineup) =>
  planRally(serving, zone, h, a).winner === "home";

describe("four bench players, four different jobs", () => {
  const gains = (base: Lineup, slot: 1 | 2 | 3 | 4 | 5 | 6, pid: string) => {
    const b = profile(base), a = profile(applySwap(base, slot, pid));
    return {
      pass: a.passAt[slot] - b.passAt[slot], set: a.setter - b.setter, hit: a.hitter - b.hitter,
      block: a.block - b.block, dig: a.dig - b.dig,
    };
  };
  it("each bench player's biggest gain is a different ability", () => {
    const top = (g: Record<string, number>) => Object.entries(g).sort((x, y) => y[1] - x[1])[0]![0];
    const jobs = [
      top(gains(H, 4, "p_A")), top(gains(H, 2, "p_B")), top(gains(A, 4, "o_HIT")), top(gains(A, 6, "o_DEF")),
    ];
    expect(jobs).toEqual(["pass", "set", "hit", "dig"]);
    expect(new Set(jobs).size).toBe(4);
    expect(BENCH_INFO["p_A"]!.role).toBe("receiver");
    expect(BENCH_INFO["p_B"]!.role).toBe("setter");
    expect(BENCH_INFO["o_HIT"]!.role).toBe("hitter");
    expect(BENCH_INFO["o_DEF"]!.role).toBe("defender");
  });
  it("our two subs each give something up", () => {
    expect(gains(H, 4, "p_A").hit).toBeLessThan(-5);     // Casey OUT is the best hitter
    expect(gains(H, 2, "p_B").block).toBeLessThan(-5);   // Taylor S2 is the right-side blocker
  });
  it("the steady receiver really is steadier, the setter really is a better setter", () => {
    expect(RATINGS["p_A"]!.pass).toBeGreaterThan(RATINGS["p_OUT"]!.pass + 30);
    expect(RATINGS["p_B"]!.set).toBeGreaterThan(RATINGS["p_S2"]!.set + 20);
    expect(RATINGS["o_HIT"]!.attack).toBeGreaterThan(RATINGS["o_S3"]!.attack);
    expect(RATINGS["o_DEF"]!.dig).toBeGreaterThan(RATINGS["o_S6"]!.dig + 40);
  });
});

describe("the dice never depend on the lineups", () => {
  it("same possession seed gives the same dice", () => {
    expect(diceFor("cp2:away:slot4:14")).toEqual(diceFor("cp2:away:slot4:14"));
  });
  it("Hold, swap and Mob's sub are compared on identical dice", () => {
    const setups: Setup[] = [
      { serving: "away", zone: "slot4", home: H, away: A, seed: "s" },
      { serving: "away", zone: "slot4", home: applySwap(H, 4, "p_A"), away: A, seed: "s" },
      { serving: "away", zone: "slot4", home: H, away: applySwap(A, 6, "o_DEF"), seed: "s" },
    ];
    const dice = diceFor("s");
    for (const s of setups) expect(resolve(s, dice).dice).toEqual(dice);
  });
});

describe("what each lane teaches (fixed seeds, same dice for every scenario)", () => {
  const plan = chooseMobSub("away", "slot4", H, "x")!;
  const mob = applySwap(A, plan.slot, plan.pid);
  it("aimed at our weak receiver, Hold loses and Passer A wins", () => {
    expect(won("away", "slot4", H, A)).toBe(false);
    expect(won("away", "slot4", H, mob)).toBe(false);
    expect(won("away", "slot4", applySwap(H, 4, "p_A"), A)).toBe(true);
    expect(won("away", "slot4", applySwap(H, 4, "p_A"), mob)).toBe(true);
  });
  it("Mob's sub changes a result even though we only held", () => {
    for (const z of ["slot5", "slot6"] as const) {
      expect(won("away", z, H, A)).toBe(true);
      expect(won("away", z, H, mob)).toBe(false);
    }
  });
  it("the same swap is a trap on a lane it does not help", () => {
    expect(winChance({ serving: "away", zone: "slot5", home: applySwap(H, 4, "p_A"), away: A, seed: "x" }, "home"))
      .toBeLessThan(winChance({ serving: "away", zone: "slot5", home: H, away: A, seed: "x" }, "home") - 0.2);
  });
  it("win chance moves with the setup, and the displayed chance agrees with the dice", () => {
    const base = winChance({ serving: "away", zone: "slot4", home: H, away: A, seed: "x" }, "home");
    const withA = winChance({ serving: "away", zone: "slot4", home: applySwap(H, 4, "p_A"), away: A, seed: "x" }, "home");
    expect(withA).toBeGreaterThan(base + 0.15);
    for (const z of ZONE_KEYS) expect(winChance({ serving: "away", zone: z, home: H, away: A, seed: "x" }, "home") + winChance({ serving: "away", zone: z, home: H, away: A, seed: "x" }, "away")).toBeCloseTo(1, 5);
  });
  it("six zones, six different receivers, and the odds differ across zones", () => {
    expect(ZONE_KEYS).toHaveLength(6);
    for (const s of ["away", "home"] as const) {
      const recv = s === "away" ? H : A;
      expect(new Set(ZONE_KEYS.map((z) => recv[Number(z.slice(4)) as 1]))).toHaveProperty("size", 6);
      const odds = ZONE_KEYS.map((z) => winChance({ serving: s, zone: z, home: H, away: A, seed: "x" }, "home"));
      expect(new Set(odds.map((o) => o.toFixed(2))).size).toBeGreaterThanOrEqual(4);
    }
  });
  it("seeds are honest: a sub wins on the seed only where it really raises our chance", () => {
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      const mob = (h: Lineup) => { const p = chooseMobSub(s, z, h, "x"); return p ? applySwap(A, p.slot, p.pid) : A; };
      const ch = (h: Lineup) => winChance({ serving: s, zone: z, home: h, away: mob(h), seed: "x" }, "home");
      const subs = [applySwap(H, 4, "p_A"), applySwap(H, 2, "p_B")];
      const best = subs.sort((a, b) => ch(b) - ch(a))[0]!;
      const helps = ch(best) > ch(H) + 0.03;
      const subWins = won(s, z, best, mob(best));
      if (helps) { expect(subWins, `${s} ${z}: helpful sub wins`).toBe(true); expect(won(s, z, H, mob(H)), `${s} ${z}: hold loses`).toBe(false); }
      else expect(subWins, `${s} ${z}: unhelpful sub must not win`).toBe(false);
    }
  });
});

describe("Midnight Mob decides its own sub", () => {
  it("serving, it fixes its weakest defense, whether or not we hold", () => {
    const holdPlan = chooseMobSub("away", "slot4", H, "x")!;
    const swapPlan = chooseMobSub("away", "slot4", applySwap(H, 4, "p_A"), "x")!;
    expect(holdPlan.pid).toBe("o_DEF");
    expect(holdPlan.slot).toBe(6);
    expect(holdPlan.weakness).toContain("digging");
    expect({ pid: swapPlan.pid, slot: swapPlan.slot }).toEqual({ pid: holdPlan.pid, slot: holdPlan.slot });
  });
  it("receiving, it chooses by what this lane needs, so the pick changes", () => {
    expect(chooseMobSub("home", "slot5", H, "x")!.pid).toBe("o_HIT");
    expect(chooseMobSub("home", "slot6", H, "x")!.pid).toBe("o_HIT");
    expect(chooseMobSub("home", "slot4", H, "x")).toBeNull();    // no sub closes a gap there: it holds
    expect(chooseMobSub("away", "slot5", H, "x")!.pid).toBe("o_DEF");   // serving, a different weakness matters
  });
  it("its sub makes its own side better, not ours", () => {
    const plan = chooseMobSub("away", "slot5", H, "x")!;
    expect(plan.card.after).toBeGreaterThan(plan.card.before);
  });
});

describe("sub cards lead with what changes next rally, then what you give up", () => {
  const setup = (serving: "home" | "away", zone: ZoneKey): Setup => ({ serving, zone, home: H, away: A, seed: "x" });
  it("Passer A at the weak lane: steadier passing, costs kill power and the last sub", () => {
    const c = describeSub(setup("away", "slot4"), "home", 4, "p_A", 0);
    expect(c.helps).toBe(true);
    expect(c.nextRally).toMatch(/Steadier passing on tricky serves/);
    expect(c.giveUp).toMatch(/Less kill power/);
    expect(c.giveUp).toMatch(/last sub of the set/i);
    expect(c.after).toBeGreaterThan(c.before);
  });
  it("Passer A on a lane he does not cover, or when we serve, says there is no change and why", () => {
    const off = describeSub(setup("away", "slot5"), "home", 4, "p_A", 0);
    expect(off.helps).toBe(false);
    expect(off.nextRally).toMatch(/No change this rally.*zone 5.*zone 4/);
    const serving = describeSub(setup("home", "slot4"), "home", 4, "p_A", 0);
    expect(serving.nextRally).toMatch(/only helps when Home receives, and Home is serving/);
  });
  it("Passer B: a setter who bails out imperfect passes, gives up block", () => {
    const c = describeSub(setup("away", "slot4"), "home", 2, "p_B", 0);
    expect(c.nextRally).toMatch(/setter who makes imperfect passes easier to attack/);
    expect(c.giveUp).toMatch(/softer block/);
  });
  it("Vega keeps hard-driven balls alive; Nakamura challenges the block", () => {
    const d = describeSub(setup("away", "slot5"), "away", 6, "o_DEF", 3);
    expect(d.nextRally).toMatch(/Hard-driven balls stay alive/);
    expect(d.giveUp).toMatch(/Only the sub itself: 3 left/);
    const h = describeSub(setup("home", "slot5"), "away", 4, "o_HIT", 3);
    expect(h.nextRally).toMatch(/challenge the block/);
  });
});

describe("replay and score", () => {
  it("planning the same setup twice is identical", () => {
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      expect(planRally(s, z, H, A)).toEqual(planRally(s, z, H, A));
    }
  });
  it("the finish follows the verdict", () => {
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      const p = planRally(s, z, H, A);
      expect(p.finish).toBe(p.winner === "home" ? "save" : "impact");
    }
  });
  it("score is derived: one point, and recomputing never adds a second", () => {
    expect(scoreAfter(SCORE_BASE, "away")).toEqual({ home: 12, away: 12 });
    expect(scoreAfter(SCORE_BASE, "away")).toEqual(scoreAfter(SCORE_BASE, "away"));
    expect(SCORE_BASE).toEqual({ home: 12, away: 11 });
  });
});

describe("the server stands behind their own end line and serves from the hand", () => {
  it("both teams: the service spot and the hand are outside the court, behind that team's end line", () => {
    const away = serviceSpot("away"), home = serviceSpot("home");
    expect(behindEndLine("away", away.hand)).toBe(true);
    expect(behindEndLine("home", home.hand)).toBe(true);
    expect(away.hand.y).toBeLessThan(COURT_TOP);
    expect(home.hand.y).toBeGreaterThan(COURT_BOTTOM);
    expect(behindEndLine("away", home.hand)).toBe(false);
  });
  it("away slot 1 is back-left from the coach's seat, home slot 1 is back-right", () => {
    expect(cell("away", 1).x).toBeLessThan(COL_W);
    expect(cell("away", 1).y).toBe(COURT_TOP);
    expect(cell("home", 1).x).toBeGreaterThan(COL_W * 2 - 1);
    expect(cell("home", 1).y).toBeGreaterThan(COURT_BOTTOM - 91);
    expect(cell("away", 4).x).toBeGreaterThan(COL_W * 2 - 1);   // their left-front is on our right
  });
  for (const serving of ["away", "home"] as const) {
    it(`${serving} serving: the ball leaves the hand and lands on the receiver's feet`, () => {
      const p = planRally(serving, "slot5", H, A);
      const legs = buildLegs(p);
      const hand = serviceSpot(serving).hand;
      expect(legs[0]!.from).toEqual(hand);
      const recv = serving === "home" ? "away" : "home";
      const f = feet(recv, 5);
      expect(legs[0]!.to).toEqual({ x: f.x + p.landing.dx, y: f.y + p.landing.dy });
      const v = viewAt(p, legs, T_WINDUP);
      expect(Math.hypot(v.ball.x - hand.x, v.ball.y - hand.y)).toBeLessThan(0.5);
      expect(viewAt(p, legs, T_WINDUP - 1).actors[`${serving}-1`]!.pose).toBe("windup");   // the server winds up first
    });
  }
  it("legs are continuous, and the still final frame is the last animated frame", () => {
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      const p = planRally(s, z, H, A);
      const legs = buildLegs(p);
      for (let i = 1; i < legs.length; i++) expect(legs[i]!.from).toEqual(legs[i - 1]!.to);
      const end = totalTime(legs);
      expect(stageOf(legs, end)).toBe("done");
      const last = viewAt(p, legs, end), near = viewAt(p, legs, end - 1);
      expect(last.fxQ).toBe(1);
      expect(Object.fromEntries(Object.entries(last.actors).map(([k, a]) => [k, a.pose])))
        .toEqual(Object.fromEntries(Object.entries(near.actors).map(([k, a]) => [k, a.pose])));
      expect(Math.hypot(last.ball.x - near.ball.x, last.ball.y - near.ball.y)).toBeLessThan(3);
    }
  });
  it("the serve flight moves monotonically from hand to receiver", () => {
    const p = planRally("away", "slot4", H, A);
    const legs = buildLegs(p);
    let prev = -1;
    for (let t = T_WINDUP; t <= T_WINDUP + legs[0]!.dur; t += 40) {
      const v = viewAt(p, legs, t);
      expect(v.flightP).toBeGreaterThanOrEqual(prev);
      prev = v.flightP;
    }
    expect(viewAt(p, legs, T_WINDUP + legs[0]!.dur).flightP).toBeCloseTo(1, 5);
    expect(prev).toBeGreaterThan(0.99);
    expect(seedForPossession("away", "slot4")).toBe("cp2:away:slot4:6");
  });
});

// ── Layout rules for the capture pass ───────────────────────────────────────
import * as G from "./geometry";

describe("layout: ghosts, servers, benches and the impact spot", () => {
  const SLOTS = [1, 2, 3, 4, 5, 6] as const;
  // Ghost figure box is 40 x 52 local units; horns reach 2 above it, arms 9 beyond each side in the impact pose.
  const ghostBox = (side: "home" | "away", slot: (typeof SLOTS)[number], lift = 0) => {
    const c = G.cell(side, slot), cx = c.x + c.w / 2, s = G.GHOST_SCALE;
    const top = c.y + G.GHOST_TOP - 2 * s - G.BOB - lift;
    return { left: cx - 29 * s - 3, right: cx + 29 * s + 3, top, bottom: c.y + G.GHOST_TOP + 52 * s };
  };
  it("every on-court ghost stays inside the end lines through its idle bounce and a save lift", () => {
    for (const side of ["home", "away"] as const) for (const slot of SLOTS) {
      const b = ghostBox(side, slot, G.SAVE_LIFT);
      expect(b.top, `${side} ${slot} top`).toBeGreaterThan(G.COURT_TOP);
      expect(b.bottom, `${side} ${slot} bottom`).toBeLessThan(G.COURT_BOTTOM);
    }
  });
  it("names and notes stay inside their own half, clear of the net tape", () => {
    for (const side of ["home", "away"] as const) for (const slot of SLOTS) {
      const c = G.cell(side, slot);
      const noteBottom = c.y + G.NOTE_Y + 2;
      if (side === "away") expect(noteBottom).toBeLessThan(G.NET_Y - 4.5);
      expect(c.y + G.NAME_Y - 13).toBeGreaterThan(ghostBox(side, slot).bottom - 1);
    }
  });
  it("both servers and their whole toss stay behind their own end line", () => {
    for (const side of ["away", "home"] as const) {
      const sp = G.serviceSpot(side);
      const top = sp.y - G.BOB, bottom = sp.y + 52 * sp.scale;
      if (side === "away") expect(bottom).toBeLessThan(G.COURT_TOP); else expect(top).toBeGreaterThan(G.COURT_BOTTOM);
      const p = planRally(side, "slot4", H, A), legs = buildLegs(p);
      for (let t = 0; t < T_WINDUP; t += 20) {
        const ball = viewAt(p, legs, t).ball;
        expect(behindEndLine(side, { x: ball.x, y: ball.y - 4.5 }), `${side} toss top t=${t}`).toBe(true);
        expect(behindEndLine(side, { x: ball.x, y: ball.y + 4.5 }), `${side} toss bottom t=${t}`).toBe(true);
      }
    }
  });
  it("with the benches off the court, the view holds both servers, the whole toss and the bunting", () => {
    const away = G.serviceSpot("away");
    expect(G.VIEW_TOP + 8, "bunting above the toss").toBeLessThan(away.hand.y - 14 - 4.5);   // highest point of the toss
    expect(G.VIEW_TOP).toBeLessThan(away.y - G.BOB - 2 * away.scale);                         // horns
    const home = G.serviceSpot("home");
    expect(home.y + 52 * home.scale).toBeLessThan(G.VIEW_BOTTOM);
    expect(home.name.y + 7).toBeLessThan(G.VIEW_BOTTOM);
    expect(G.VIEW_H).toBe(G.VIEW_BOTTOM - G.VIEW_TOP);
  });
  it("every rally ends its impact on a clear patch of floor: no ghost, no name", () => {
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      for (const [h, a] of [[H, A], [applySwap(H, 4, "p_A"), applySwap(A, 6, "o_DEF")]] as const) {
        const p = planRally(s, z, h, a), legs = buildLegs(p);
        const fx = viewAt(p, legs, totalTime(legs)).fxAt;
        const fxBox = { left: fx.x - 26, right: fx.x + 26, top: fx.y - 12, bottom: fx.y + 12 };
        for (const side of ["home", "away"] as const) for (const slot of SLOTS) {
          const g = ghostBox(side, slot);
          const c = G.cell(side, slot), cx = c.x + c.w / 2;
          const name = { left: cx - 46, right: cx + 46, top: c.y + G.NAME_Y - 13, bottom: c.y + G.NOTE_Y + 3 };
          for (const [what, b] of [["ghost", g], ["name", name]] as const) {
            const hit = fxBox.left < b.right && fxBox.right > b.left && fxBox.top < b.bottom && fxBox.bottom > b.top;
            expect(hit, `${s} ${z}: impact at ${fx.x.toFixed(0)},${fx.y.toFixed(0)} hits ${side} ${slot} ${what}`).toBe(false);
          }
        }
      }
    }
  });
});
// -- A blocked counterattack ends on the hitter's own floor ------------------
describe("a blocked counterattack: the block turns the ball back onto the hitter's floor", () => {
  const mobPlan = chooseMobSub("away", "slot4", applySwap(H, 4, "p_A"), "x")!;
  const preview = planRally("away", "slot4", applySwap(H, 4, "p_A"), applySwap(A, mobPlan.slot, mobPlan.pid));
  const onSide = (side: "home" | "away", y: number) => (side === "away" ? y < G.NET_Y : y > G.NET_Y);

  it("Passer A preview: same seed, odds and winner, now told as a Home block", () => {
    expect(preview.seed).toBe("cp2:away:slot4:6");
    expect(preview.winner).toBe("home");
    expect(preview.final).toBe("stopped");
    expect(Math.round(preview.winChance * 100)).toBe(51);
    expect(preview.label).toBe("BLOCK");
    expect(preview.description.startsWith("Home blocks the counterattack.")).toBe(true);
    const last = preview.chips[preview.chips.length - 1]!;
    expect(last.phase).toBe("Block");
    expect(last.text).toBe("Jordan S3 blocks Okafor's counterattack.");
    expect(last.good).toBe(true);
  });

  it("Okafor swings from the Mob side, Home's front-row ghost meets it at the tape, and it lands on the Mob floor", () => {
    const legs = buildLegs(preview);
    const counter = legs[legs.length - 2]!, block = legs[legs.length - 1]!;
    expect(counter.kind).toBe("counter");
    expect(counter.actors["away-3"]).toBe("windup");               // Okafor
    expect(counter.from.y).toBeLessThan(G.NET_Y);                  // hit from the Mob side
    expect(block.kind).toBe("block");
    expect(block.end).toBe("floor");
    expect(block.actors["home-3"]).toBe("block");                  // front row, across the net
    expect(Math.abs(block.from.y - G.NET_Y)).toBeLessThanOrEqual(4); // contact at the net
    expect(block.to.y).toBeLessThan(G.NET_Y);                      // Mob floor
    const v = viewAt(preview, legs, totalTime(legs));
    expect(v.fxAt).toEqual(block.to);                              // the effect plays where it lands
    expect(v.ball.y).toBeLessThan(G.NET_Y);
    expect(v.blockAt).toEqual(block.from);
    expect(v.actors["home-3"]!.lift).toBeLessThan(0);              // reaching up to the net
  });

  it("every blocked counter, either side serving: the ball reverses at the net and never shows on the blocker's floor", () => {
    let seen = 0;
    for (const s of ["away", "home"] as const) for (const z of ZONE_KEYS) {
      for (const h of [H, applySwap(H, 4, "p_A"), applySwap(H, 2, "p_B")]) {
        for (const a of [A, applySwap(A, 6, "o_DEF"), applySwap(A, 4, "o_HIT")]) {
          const p = planRally(s, z, h, a);
          if (p.final !== "stopped") continue;
          seen++;
          const R = s === "away" ? "home" : "away";
          const legs = buildLegs(p);
          const counter = legs[legs.length - 2]!, block = legs[legs.length - 1]!;
          expect(block.kind).toBe("block");
          // direction change at contact: toward the blocker's side, then back toward the hitter's
          expect(Math.sign(counter.to.y - counter.from.y)).toBe(-Math.sign(block.to.y - block.from.y));
          expect(onSide(s, block.to.y), `${s} ${z} lands on ${s}'s floor`).toBe(true);
          const start = T_WINDUP + legs.slice(0, -2).reduce((x, l) => x + l.dur, 0);
          for (let t = start; t <= totalTime(legs); t += 10) {
            const v = viewAt(p, legs, t);
            expect(onSide(R, v.shadow.y), `${s} ${z} t=${t}: ball over the blocker's floor`).toBe(false);
          }
          expect(viewAt(p, legs, landTime(legs)).ball).toEqual(block.to); // reveal time = landing
          // the still streak stays clear of every name and note
          const k = reboundStreak(block.from, block.to);
          for (const side of ["home", "away"] as const) for (const slot of [1, 2, 3, 4, 5, 6] as const) {
            const c = G.cell(side, slot), cx = c.x + c.w / 2;
            const name = { left: cx - 26, right: cx + 26, top: c.y + G.NAME_Y - 13, bottom: c.y + G.NOTE_Y + 3 };
            for (let i = 0; i <= 20; i++) {
              const x = k.from.x + (k.to.x - k.from.x) * (i / 20), y = k.from.y + (k.to.y - k.from.y) * (i / 20);
              expect(x > name.left && x < name.right && y > name.top && y < name.bottom, `${s} ${z}: streak crosses ${side} ${slot} name`).toBe(false);
            }
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("Hold is unchanged: Casey is stuffed and the ball lands on the Home floor", () => {
    const hold = planRally("away", "slot4", H, applySwap(A, chooseMobSub("away", "slot4", H, "x")!.slot, chooseMobSub("away", "slot4", H, "x")!.pid));
    expect(hold.winner).toBe("away");
    expect(hold.final).toBe("stuff");
    expect(hold.label).toBe("STUFFED");
    const legs = buildLegs(hold);
    expect(legs[legs.length - 1]!.to.y).toBeGreaterThan(G.NET_Y);
    expect(viewAt(hold, legs, totalTime(legs)).blockAt).toBeNull();
  });
});