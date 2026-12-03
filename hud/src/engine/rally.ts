/**
 * Court Phantom — rally model (pure, no React, no I/O).
 *
 * Everything the simulator shows about a rally comes from here, so the same
 * setup always produces the same verdict, the same seeded visual details and
 * the same score. Nothing in this file touches a match, a sub count or storage.
 *
 *   lineupStateOf  — maps (swap chosen?, counter chosen?) to a LineupState.
 *                    Hold + counter is its own state, not the swapped lineup.
 *   planRally      — verdict, finish (save vs impact), seeded jitter, text.
 *   scoreAfter     — score is DERIVED from a fixed base plus this rally's
 *                    point, never accumulated, so a replay cannot award twice.
 */

import {
  ZONE_MATCHUPS, RALLY_OUTCOMES,
  type LineupState, type ZoneKey, type RallyOutcome,
} from "./fixture2";

export type Score = { home: number; away: number };
/** Score at the start of this possession. Seeded, simulation only. */
export const SCORE_BASE: Score = { home: 12, away: 11 };

export function lineupStateOf(swapActive: boolean, counterActive: boolean): LineupState {
  if (swapActive && counterActive) return "countered";
  if (swapActive) return "withA";
  if (counterActive) return "heldCountered";
  return "base";
}

export function oddsFor(zone: ZoneKey, state: LineupState): number {
  const z = ZONE_MATCHUPS[zone];
  switch (state) {
    case "base": return z.sideOutOdds;
    case "withA": return z.sideOutWithA;
    case "heldCountered": return z.sideOutHeldCountered;
    case "countered": return z.sideOutCountered;
  }
}

// ---- seeded randomness -----------------------------------------------------

export function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seedFor = (zone: ZoneKey, state: LineupState) => `cp1:${zone}:${state}`;

// ---- the plan --------------------------------------------------------------

export type Finish = "save" | "impact";

export interface RallyPlan {
  seed: string;
  zone: ZoneKey;
  state: LineupState;
  winner: "home" | "away";
  quality: RallyOutcome["receiveQuality"];
  /** Save when we win the point, impact when they do. */
  finish: Finish;
  /** Short word shown on the court at the finish. */
  label: string;
  /** One-line verdict. */
  description: string;
  /** Why it happened, in plain language. */
  why: string;
  odds: number;
  /** Seeded landing offset, in court units. */
  landing: { dx: number; dy: number };
  /** Seeded burst angles in degrees. */
  sparks: number[];
}

const LABEL: Record<RallyOutcome["receiveQuality"], string> = {
  perfect: "PERFECT!", good: "SAVE!", poor: "IMPACT", error: "ACE",
};
const PHRASE: Record<RallyOutcome["receiveQuality"], string> = {
  perfect: "delivered a perfect pass",
  good: "kept the pass playable",
  poor: "could only manage a weak pass",
  error: "shanked the pass",
};

export function planRally(zone: ZoneKey, state: LineupState, receiverName: string): RallyPlan {
  const o = RALLY_OUTCOMES[zone][state];
  const z = ZONE_MATCHUPS[zone];
  const seed = seedFor(zone, state);
  const rnd = mulberry32(hashSeed(seed));
  const landing = { dx: Math.round((rnd() - 0.5) * 14), dy: Math.round((rnd() - 0.5) * 10) };
  const sparks = Array.from({ length: 6 }, (_, i) => Math.round(i * 60 + rnd() * 40));
  const odds = oddsFor(zone, state);
  return {
    seed, zone, state,
    winner: o.winner,
    quality: o.receiveQuality,
    finish: o.winner === "home" ? "save" : "impact",
    label: LABEL[o.receiveQuality],
    description: o.description,
    why: `${receiverName} ${PHRASE[o.receiveQuality]} at the ${z.label.toLowerCase()}. ` +
         `Estimated side-out for this setup: ${Math.round(odds * 100)}%.`,
    odds, landing, sparks,
  };
}

/** Score is base + this rally's point. Pure, so calling it twice never adds twice. */
export function scoreAfter(base: Score, winner: "home" | "away"): Score {
  return winner === "home"
    ? { home: base.home + 1, away: base.away }
    : { home: base.home, away: base.away + 1 };
}
