/**
 * Court Phantom — what a sub changes, in plain language, and Midnight Mob's own sub decision.
 *
 * Every sentence on a sub card is read from the same ratings the rally uses, so the card
 * cannot promise something the simulation will not deliver.
 */
import type { Slot } from "./types";
import { MatchState, buildResultSet } from "./matchState";
import { AWAY_SNAPSHOT, AWAY_BENCH_CANDIDATES, AWAY_PLAYER_NAMES, HOME_PLAYER_NAMES } from "./fixture2";
import { profile, BENCH_INFO, type Lineup, type Side, type TeamProfile } from "./roster";
import { ZONE_SLOT, ZONE_LABEL, winChance, type ZoneKey, type Setup } from "./rallySim";

export const applySwap = (l: Lineup, slot: Slot, incoming: string): Lineup => ({ ...l, [slot]: incoming });
const NAMES = (side: Side) => (side === "home" ? HOME_PLAYER_NAMES : AWAY_PLAYER_NAMES);
const rnd = (n: number) => Math.round(n);

type Metric = "pass" | "set" | "hit" | "block" | "dig";
interface Change { metric: Metric; before: number; after: number; delta: number }

/** Which metrics a rally actually uses for a side. A change outside this set does nothing next rally. */
function usedMetrics(side: Side, serving: Side): Metric[] {
  return side === serving ? ["block", "dig", "hit", "set"] : ["pass", "set", "hit", "block"];
}

function metricValue(p: TeamProfile, m: Metric, laneSlot: Slot): number {
  switch (m) {
    case "pass": return p.passAt[laneSlot];
    case "set": return p.setter;
    case "hit": return p.hitter;
    case "block": return p.block;
    case "dig": return p.dig;
  }
}

function phrase(c: Change, lane: string): { gain: string; loss: string } {
  const span = `${rnd(c.before)} → ${rnd(c.after)}`;
  switch (c.metric) {
    case "pass":  return { gain: `Steadier passing on tricky serves at the ${lane} (${span})`, loss: `Shakier passing at the ${lane} (${span})` };
    case "set":   return { gain: `A setter who makes imperfect passes easier to attack (${span})`, loss: `A weaker setter: imperfect passes are harder to attack (${span})` };
    case "hit":   return { gain: `A hitter who can challenge the block (${span})`, loss: `Less kill power against the block (${span})` };
    case "block": return { gain: `A tougher block at the net (${span})`, loss: `A softer block at the net (${span})` };
    case "dig":   return { gain: `Hard-driven balls stay alive (${span})`, loss: `Hard-driven balls get through more often (${span})` };
  }
}

export interface SubCard {
  side: Side; pid: string; slot: Slot; outgoing: string;
  title: string;          // the bench player's job: "Steady receiver"
  nextRally: string;      // LEAD: what changes in the next rally
  giveUp: string;         // what the sub costs
  before: number; after: number;   // the subbing side's chance to win the rally
  helps: boolean;         // does it change anything this rally?
}

export function describeSub(
  setup: Setup, side: Side, slot: Slot, pid: string, remainingAfter: number,
): SubCard {
  const lineups = { home: setup.home, away: setup.away };
  const outgoing = lineups[side][slot]!;
  const lane = ZONE_LABEL[setup.zone].toLowerCase();
  const laneSlot = ZONE_SLOT[setup.zone];
  const before = profile(lineups[side]);
  const after = profile(applySwap(lineups[side], slot, pid));
  const used = usedMetrics(side, setup.serving);

  const changes: Change[] = used.map((m) => {
    const b = metricValue(before, m, laneSlot), a = metricValue(after, m, laneSlot);
    return { metric: m, before: b, after: a, delta: a - b };
  }).filter((c) => Math.abs(c.delta) >= 3);
  const gains = changes.filter((c) => c.delta > 0).sort((a, b) => b.delta - a.delta);
  const losses = changes.filter((c) => c.delta < 0).sort((a, b) => a.delta - b.delta);

  const info = BENCH_INFO[pid];
  const name = NAMES(side)[pid] ?? pid;
  const b = winChance(setup, side);
  const a = winChance({ ...setup, [side === "home" ? "home" : "away"]: applySwap(lineups[side], slot, pid) }, side);

  let nextRally: string;
  if (gains.length) {
    nextRally = phrase(gains[0]!, lane).gain;
  } else if (info?.role === "receiver" && side !== setup.serving) {
    nextRally = `No change this rally: the serve is aimed at slot ${laneSlot}, not slot ${slot}.`;
  } else if (info?.role === "receiver") {
    nextRally = `No change this rally: ${name} only helps when ${side === "home" ? "you receive" : "they receive"}, and ${side === "home" ? "you are" : "they are"} serving.`;
  } else if (info?.role === "defender" && side !== setup.serving) {
    nextRally = `No change this rally: ${name} digs hard-driven balls, and ${side === "home" ? "you are" : "they are"} receiving.`;
  } else {
    nextRally = "No change this rally.";
  }

  const parts: string[] = [];
  if (losses.length) parts.push(phrase(losses[0]!, lane).loss);
  if (remainingAfter === 0) parts.push("Uses the last sub of the set");
  const giveUp = parts.length ? parts.join(". ") + "." : `Only the sub itself: ${remainingAfter} left after this.`;

  return { side, pid, slot, outgoing, title: info?.title ?? "Substitute", nextRally, giveUp, before: b, after: a, helps: gains.length > 0 };
}

// ── Midnight Mob decides its own sub ─────────────────────────────────────────

/** What good looks like for each ability. A gap against these is a weakness. */
const PAR = { hit: 84, pass: 62, set: 58, dig: 58, block: 64 } as const;

export interface MobPlan {
  pid: string; slot: Slot; outgoing: string;
  name: string; outName: string;
  weakness: string;   // plain-language reason
  card: SubCard;
}

function gapOf(p: TeamProfile, serving: Side, laneSlot: Slot): Partial<Record<Metric, number>> {
  const g = (m: Metric) => Math.max(0, PAR[m === "hit" ? "hit" : m] - metricValue(p, m, laneSlot));
  return usedMetrics("away", serving).reduce((acc, m) => ({ ...acc, [m]: g(m) }), {} as Partial<Record<Metric, number>>);
}
const gapTotal = (g: Partial<Record<Metric, number>>) => Object.values(g).reduce((a, b) => a + (b ?? 0), 0);

const WEAK_WORDS: Record<Metric, string> = {
  pass: "passing", set: "setting", hit: "attacking into a block", block: "blocking", dig: "digging hard-driven balls",
};

/**
 * Midnight Mob looks at its OWN weakest area for this rally (against what good looks like),
 * and brings on the legal bench player who closes the biggest gap. It does this whatever
 * we do, including when we hold. Returns null when no legal sub closes a gap by 3 or more.
 */
export function chooseMobSub(serving: Side, zone: ZoneKey, home: Lineup, seed: string): MobPlan | null {
  const base = AWAY_SNAPSHOT.lineup as Lineup;
  const laneSlot = ZONE_SLOT[zone];
  const ms = new MatchState(AWAY_SNAPSHOT);
  const results = buildResultSet(ms, AWAY_BENCH_CANDIDATES.map((c) => ({ ...c, outgoing: base[c.proposed_slot]! })));
  const legal = results.filter((r) => r.action === "swap" && r.eligible) as Extract<(typeof results)[number], { action: "swap" }>[];
  const gapsBefore = gapOf(profile(base), serving, laneSlot);
  const totalBefore = gapTotal(gapsBefore);

  let best: { r: (typeof legal)[number]; closed: number; top: Metric } | null = null;
  for (const r of legal) {
    const gapsAfter = gapOf(profile(applySwap(base, r.swap.slot, r.player_id)), serving, laneSlot);
    const closed = totalBefore - gapTotal(gapsAfter);
    const top = (Object.keys(gapsBefore) as Metric[])
      .map((m) => ({ m, d: (gapsBefore[m] ?? 0) - (gapsAfter[m] ?? 0) }))
      .sort((a, b) => b.d - a.d)[0]!.m;
    if (closed >= 3 && (!best || closed > best.closed)) best = { r, closed, top };
  }
  if (!best) return null;
  const { r, top } = best;
  const setup: Setup = { serving, zone, home, away: base, seed };
  const card = describeSub(setup, "away", r.swap.slot, r.player_id, 15 - AWAY_SNAPSHOT.substitutionCount - 1);
  const have = metricValue(profile(base), top, laneSlot);
  return {
    pid: r.player_id, slot: r.swap.slot, outgoing: base[r.swap.slot]!,
    name: AWAY_PLAYER_NAMES[r.player_id] ?? r.player_id, outName: AWAY_PLAYER_NAMES[base[r.swap.slot]!] ?? "",
    weakness: `Its weakest area is ${WEAK_WORDS[top]} (${rnd(have)} against ${PAR[top]} for a strong team).`,
    card,
  };
}

