/**
 * Court Phantom — rally simulation (pure). Serve, pass, set, attack, dig, counter-attack.
 *
 * Fairness rule: the dice depend ONLY on the possession seed, never on the lineups.
 * So Hold, a swap, and Midnight Mob's sub are compared on the same dice, and the
 * result changes only because a lineup changed. The win chance shown in the UI is
 * the fraction of an even grid of dice that this same function resolves our way.
 */
import type { Slot } from "./types";
import { RATINGS, profile, type Lineup, type Side } from "./roster";
import { mulberry32, hashSeed } from "./prng";

export type ZoneKey = "slot4" | "slot5" | "slot6";
export const ZONE_KEYS: readonly ZoneKey[] = ["slot4", "slot5", "slot6"];
export const ZONE_SLOT: Record<ZoneKey, Slot> = { slot4: 4, slot5: 5, slot6: 6 };
export const ZONE_LABEL: Record<ZoneKey, string> = {
  slot4: "Left-front gap", slot5: "Left-back channel", slot6: "Middle-back seam",
};

/** Tuning constants. One place, so the story the fixture tells is easy to see and change. */
export const K = {
  passNoise: 18, serveWeight: 0.5, perfectAt: 30, goodAt: 12, poorAt: -4,
  setBase: { perfect: 12, good: 4, poor: -10 } as Record<string, number>,
  bailWeight: { perfect: 0, good: 0.4, poor: 1 } as Record<string, number>,
  bailScale: 0.45,
  hitWeight: 0.65, attackBias: -14, attackNoise: 14, blockWeight: 0.7, killAt: 18, stuffAt: -6,
  driveWeight: 0.6, digBias: 0, digNoise: 12,
  counterHitWeight: 0.6, counterBias: -6, counterNoise: 14, counterSetScale: 0.2, counterAt: 4,
};

export type Quality = "perfect" | "good" | "poor" | "shank";
export type RallyEvent =
  | { kind: "serve"; side: Side; slot: Slot }
  | { kind: "pass"; side: Side; slot: Slot; quality: Quality }
  | { kind: "set"; side: Side; slot: Slot; bonus: number }
  | { kind: "attack"; side: Side; slot: Slot; result: "kill" | "stuffed" | "driven" }
  | { kind: "dig"; side: Side; slot: Slot; result: "up" | "floor" }
  | { kind: "counter"; side: Side; slot: Slot; result: "scored" | "stopped" };

export type FinalKind = "ace" | "kill" | "stuff" | "floor" | "counter" | "stopped";
export interface Setup { serving: Side; zone: ZoneKey; home: Lineup; away: Lineup; seed: string }
export interface RallyResult { events: RallyEvent[]; winner: Side; final: FinalKind; dice: number[] }

export const other = (s: Side): Side => (s === "home" ? "away" : "home");

export function diceFor(seed: string): number[] {
  const rnd = mulberry32(hashSeed(seed));
  return [rnd(), rnd(), rnd(), rnd()];
}

export function resolve(setup: Setup, dice: number[]): RallyResult {
  const S = setup.serving, R = other(S);
  const L = { home: setup.home, away: setup.away };
  const pS = profile(L[S]), pR = profile(L[R]);
  const n = (u: number) => 2 * u - 1;
  const recvSlot = ZONE_SLOT[setup.zone];
  const recv = RATINGS[L[R][recvSlot]]!;
  const server = RATINGS[L[S][1]]!;
  const events: RallyEvent[] = [{ kind: "serve", side: S, slot: 1 }];

  const passScore = recv.pass - K.serveWeight * server.serve + n(dice[0]!) * K.passNoise;
  const quality: Quality = passScore >= K.perfectAt ? "perfect" : passScore >= K.goodAt ? "good" : passScore >= K.poorAt ? "poor" : "shank";
  events.push({ kind: "pass", side: R, slot: recvSlot, quality });
  if (quality === "shank") return { events, winner: S, final: "ace", dice };

  const bail = (pR.setter - 50) * K.bailScale;
  const bonus = K.setBase[quality]! + bail * K.bailWeight[quality]!;
  events.push({ kind: "set", side: R, slot: pR.setterSlot, bonus });

  const attackScore = K.hitWeight * pR.hitter + bonus - K.blockWeight * pS.block + K.attackBias + n(dice[1]!) * K.attackNoise;
  if (attackScore >= K.killAt) {
    events.push({ kind: "attack", side: R, slot: pR.hitterSlot, result: "kill" });
    return { events, winner: R, final: "kill", dice };
  }
  if (attackScore < K.stuffAt) {
    events.push({ kind: "attack", side: R, slot: pR.hitterSlot, result: "stuffed" });
    return { events, winner: S, final: "stuff", dice };
  }
  events.push({ kind: "attack", side: R, slot: pR.hitterSlot, result: "driven" });

  const digScore = pS.dig - K.driveWeight * pR.hitter + K.digBias + n(dice[2]!) * K.digNoise;
  if (digScore < 0) {
    events.push({ kind: "dig", side: S, slot: pS.diggerSlot, result: "floor" });
    return { events, winner: R, final: "floor", dice };
  }
  events.push({ kind: "dig", side: S, slot: pS.diggerSlot, result: "up" });

  const counterScore = K.counterHitWeight * pS.hitter + K.counterSetScale * (pS.setter - 50) - K.blockWeight * pR.block + K.counterBias + n(dice[3]!) * K.counterNoise;
  const scored = counterScore >= K.counterAt;
  events.push({ kind: "counter", side: S, slot: pS.hitterSlot, result: scored ? "scored" : "stopped" });
  return { events, winner: scored ? S : R, final: scored ? "counter" : "stopped", dice };
}

/** Share of an even 4-dimensional grid of dice that `side` wins. An estimate, shown as one. */
export function winChance(setup: Setup, side: Side, grid = 7): number {
  let wins = 0, total = 0;
  const pts = Array.from({ length: grid }, (_, i) => (i + 0.5) / grid);
  for (const a of pts) for (const b of pts) for (const c of pts) for (const d of pts) {
    total++;
    if (resolve(setup, [a, b, c, d]).winner === side) wins++;
  }
  return wins / total;
}

/**
 * One fixed seed per serving side and lane. They were picked so each lane tells a clear story on the
 * SAME dice: aimed at our weak receiver, Hold loses but Passer A wins; aimed at a strong lane, Midnight
 * Mob's sub flips a Hold. Dice never depend on the lineups, so scenarios compare fairly.
 */
const SEED_PICK: Record<Side, Record<ZoneKey, number>> = {
  away: { slot4: 6, slot5: 13, slot6: 9 },
  home: { slot4: 0, slot5: 3, slot6: 25 },
};
export const seedForPossession = (serving: Side, zone: ZoneKey) => `cp2:${serving}:${zone}:${SEED_PICK[serving][zone]}`;
