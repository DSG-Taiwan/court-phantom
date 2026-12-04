/**
 * Court Phantom — rally plan (pure): the verdict, the one-line result, the why, and the
 * seeded visual details. Everything is derived from the lineups and the fixed possession seed,
 * so the same setup always gives the same plan, and a replay can never differ.
 *
 * Score is DERIVED from a fixed base plus this rally's point, never accumulated,
 * so a replay cannot award a second point.
 */
import { mulberry32, hashSeed } from "./prng";
import type { Lineup, Side } from "./roster";
import {
  resolve, diceFor, winChance, seedForPossession, ZONE_SLOT, ZONE_TEXT, other,
  type FinalKind, type RallyEvent, type RallyResult, type Setup, type ZoneKey,
} from "./rallySim";
import { HOME_PLAYER_NAMES, AWAY_PLAYER_NAMES, TEAM_NAME } from "./fixture2";
import { oppositeFront } from "./geometry";

export type Score = { home: number; away: number };
/** Score at the start of this possession. Seeded, simulation only. */
export const SCORE_BASE: Score = { home: 12, away: 11 };

export function scoreAfter(base: Score, winner: Side): Score {
  return winner === "home" ? { home: base.home + 1, away: base.away } : { home: base.home, away: base.away + 1 };
}

export interface PhaseChip { phase: string; text: string; good: boolean }

export interface RallyPlan {
  seed: string; serving: Side; zone: ZoneKey;
  setup: Setup; result: RallyResult;
  winner: Side; final: FinalKind;
  /** Save when we win the point, impact when they do. */
  finish: "save" | "impact";
  label: string;
  description: string;   // one line
  why: string;
  chips: PhaseChip[];
  winChance: number;     // our chance, an estimate
  landing: { dx: number; dy: number };
  sparks: number[];
}

const LABEL: Record<FinalKind, string> = {
  ace: "ACE", kill: "KILL", stuff: "STUFFED", floor: "FLOOR", counter: "COUNTER", stopped: "BLOCK",
};

export function planRally(serving: Side, zone: ZoneKey, home: Lineup, away: Lineup): RallyPlan {
  const seed = seedForPossession(serving, zone);
  const setup: Setup = { serving, zone, home, away, seed };
  const result = resolve(setup, diceFor(seed));
  const L = { home, away };
  const nm = (side: Side, slot: number) => {
    const id = L[side][slot as 1]!;
    return (side === "home" ? HOME_PLAYER_NAMES : AWAY_PLAYER_NAMES)[id] ?? id;
  };
  const S = serving, R = other(S);
  const lane = ZONE_TEXT[zone];
  const team = (s: Side) => TEAM_NAME[s];
  const s2 = (s: Side) => TEAM_NAME[s];
  const chips: PhaseChip[] = [];
  const homeGood = (side: Side, good: boolean) => (side === "home" ? good : !good);

  for (const e of result.events) chips.push(chipFor(e, nm, lane, homeGood));
  const last = result.events[result.events.length - 1]!;
  const lastName = nm(last.side, last.slot);
  // "we" for us, "Midnight Mob" for them, with the right verb ending.
  // Both teams are named, so the verb always takes the singular form: "Home digs", "Midnight Mob digs".
  const subj = (s: Side) => team(s);
  const sub = (s: Side) => team(s);
  const v = (_s: Side, verb: string) => `${verb}s`;
  const atk = (result.events.find((x) => x.kind === "attack") as { slot: number } | undefined)?.slot ?? 0;
  const description = ((): string => {
    switch (result.final) {
      case "ace": return `Ace for ${s2(S)}. ${nm(R, ZONE_SLOT[zone])} shanks the pass.`;
      case "kill": return `Kill for ${s2(R)}. ${lastName} beats the block.`;
      case "stuff": return `Stuffed. ${subj(S)} ${v(S, "block")} ${nm(R, atk)}.`;
      case "floor": return `${subj(R)} ${v(R, "win")} it. ${lastName} cannot dig the hard-driven ball.`;
      case "counter": return `${subj(S)} ${v(S, "dig")} it up and ${v(S, "win")} the counterattack.`;
      // The ghost across the net from the hitter blocks it (the same ghost the court animates).
      case "stopped": return `${sub(R)} ${v(R, "block")} the counterattack. ${nm(R, oppositeFront(last.slot))} turns ${lastName}'s swing back onto ${team(S)}'s floor.`;
    }
  })();  const rnd = mulberry32(hashSeed(seed));
  const landing = { dx: Math.round((rnd() - 0.5) * 14), dy: Math.round((rnd() - 0.5) * 8) };
  const sparks = Array.from({ length: 6 }, (_, i) => Math.round(i * 60 + rnd() * 40));
  return {
    seed, serving, zone, setup, result,
    winner: result.winner, final: result.final,
    finish: result.winner === "home" ? "save" : "impact",
    label: LABEL[result.final], description,
    why: chips.map((c) => c.text).join(" "),
    chips, winChance: winChance(setup, "home"), landing, sparks,
  };
}

function chipFor(
  e: RallyEvent, nm: (s: Side, slot: number) => string, lane: string,
  homeGood: (s: Side, good: boolean) => boolean,
): PhaseChip {
  const who = nm(e.side, e.slot);
  switch (e.kind) {
    case "serve": return { phase: "Serve", text: `${who} serves to ${lane}.`, good: homeGood(e.side, true) };
    case "pass": {
      const t = { perfect: "delivers a perfect pass", good: "keeps the pass playable", poor: "passes it off target", shank: "shanks the pass" }[e.quality];
      return { phase: "Pass", text: `${who} ${t}.`, good: homeGood(e.side, e.quality === "perfect" || e.quality === "good") };
    }
    case "set": {
      const t = e.bonus >= 6 ? "sets it up well" : e.bonus <= -4 ? "scrambles a tough set" : "sets it cleanly";
      return { phase: "Set", text: `${who} ${t}.`, good: homeGood(e.side, e.bonus > -4) };
    }
    case "attack": {
      const t = { kill: "beats the block", stuffed: "gets stuffed at the net", driven: "drives it past the block" }[e.result];
      return { phase: "Attack", text: `${who} ${t}.`, good: homeGood(e.side, e.result !== "stuffed") };
    }
    case "dig": return {
      phase: "Dig",
      text: e.result === "up" ? `${who} digs it up.` : `${who} cannot dig it. It hits the floor.`,
      good: homeGood(e.side, e.result === "up"),
    };
    case "counter": return e.result === "scored"
      ? { phase: "Counter", text: `${who} wins the counterattack.`, good: homeGood(e.side, true) }
      : { phase: "Block", text: `${nm(other(e.side), oppositeFront(e.slot))} blocks ${who}'s counterattack.`, good: homeGood(e.side, false) };
  }
}

