/**
 * Court Phantom — fixture ratings and bench roles. Fixture values, not model output.
 *
 * Each player has five numbers (0-100). The four bench players are built to solve four
 * DIFFERENT problems, so choosing between them is a real decision:
 *
 *   Passer A   steady receiver    pass 84   holds up against tricky serves; weak hitter
 *   Passer B   bailout setter     set 84    makes imperfect passes easier to attack; soft block
 *   Nakamura   block challenger   attack 82 (Midnight Mob) can challenge a block
 *   Vega       floor defender     dig 86    (Midnight Mob) keeps hard-driven balls alive
 */
import type { Slot, PlayerId } from "./types";

export type Side = "home" | "away";
export type Dim = "pass" | "set" | "attack" | "block" | "dig" | "serve";
export type Ratings = Record<Dim, number>;
export type Lineup = Record<Slot, PlayerId>;

const r = (pass: number, set: number, attack: number, block: number, dig: number, serve: number): Ratings =>
  ({ pass, set, attack, block, dig, serve });

export const RATINGS: Record<PlayerId, Ratings> = {
  // our six on court
  p_S1:  r(55, 40, 52, 45, 52, 62),
  p_S2:  r(50, 55, 56, 60, 50, 50),   // current setter and right-side blocker
  p_S3:  r(42, 36, 70, 66, 44, 48),
  p_OUT: r(40, 30, 78, 56, 48, 55),   // best hitter, weakest passer
  p_S5:  r(64, 44, 42, 36, 60, 46),
  p_S6:  r(60, 40, 40, 32, 62, 44),
  // our bench
  p_A:   r(84, 40, 46, 42, 58, 50),
  p_B:   r(46, 80, 44, 36, 50, 48),
  // Midnight Mob on court
  o_S1:  r(52, 40, 50, 44, 55, 76),   // Rivera: the tricky server
  o_SUB1:r(50, 52, 66, 66, 48, 50),   // Reyes
  o_S3:  r(44, 38, 74, 74, 44, 48),   // Okafor
  o_S4:  r(56, 34, 44, 46, 52, 50),   // Petrov: soft hitter
  o_S5:  r(58, 42, 40, 34, 38, 46),   // Santos: weak digger
  o_S6:  r(54, 40, 38, 30, 34, 44),   // Müller: weakest digger
  // Midnight Mob bench
  o_HIT: r(46, 38, 88, 56, 40, 52),
  o_DEF: r(66, 40, 36, 30, 86, 46),
};

export type BenchRole = "receiver" | "setter" | "hitter" | "defender";
export interface BenchInfo { side: Side; role: BenchRole; title: string; blurb: string }

export const BENCH_INFO: Record<PlayerId, BenchInfo> = {
  p_A:   { side: "home", role: "receiver", title: "Steady receiver",  blurb: "Holds up against tricky serves" },
  p_B:   { side: "home", role: "setter",   title: "Bailout setter",   blurb: "Makes imperfect passes easier to attack" },
  o_HIT: { side: "away", role: "hitter",   title: "Block challenger", blurb: "Can challenge a block" },
  o_DEF: { side: "away", role: "defender", title: "Floor defender",   blurb: "Keeps hard-driven balls alive" },
};

export const FRONT: Slot[] = [2, 3, 4];
export const BACK: Slot[] = [5, 6, 1];

/** What a lineup brings to a rally. Everything a bench card talks about is read from here. */
export interface TeamProfile {
  passAt: Record<Slot, number>;
  setter: number; setterSlot: Slot;
  hitter: number; hitterSlot: Slot;
  block: number;                 // front-row average
  dig: number; diggerSlot: Slot; // back-row average, and who digs best
  serve: number;                 // slot 1 server
}

export function profile(l: Lineup): TeamProfile {
  const R = (s: Slot) => RATINGS[l[s]]!;
  const slots: Slot[] = [1, 2, 3, 4, 5, 6];
  const best = (ss: Slot[], d: Dim) => ss.reduce((b, s) => (R(s)[d] > R(b)[d] ? s : b), ss[0]!);
  const setterSlot = best(slots, "set");
  const hitterSlot = best(FRONT, "attack");
  const diggerSlot = best(BACK, "dig");
  const avg = (ss: Slot[], d: Dim) => ss.reduce((a, s) => a + R(s)[d], 0) / ss.length;
  return {
    passAt: Object.fromEntries(slots.map((s) => [s, R(s).pass])) as Record<Slot, number>,
    setter: R(setterSlot).set, setterSlot,
    hitter: R(hitterSlot).attack, hitterSlot,
    block: avg(FRONT, "block"),
    dig: avg(BACK, "dig"), diggerSlot,
    serve: R(1).serve,
  };
}
