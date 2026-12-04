/**
 * Court Phantom — rally timeline (pure).
 *
 * buildLegs turns the plan's events into ball legs, starting at the server's HAND.
 * viewAt says what to draw at a moment: ball, shadow, each ghost's pose, finish progress.
 * Reduced motion asks for the final frame (elapsed = totalTime), so the still picture is
 * the same one the animation ends on.
 */
import type { Slot } from "./types";
import type { Side } from "./roster";
import { profile } from "./roster";
import { other } from "./rallySim";
import type { RallyPlan } from "./rally";
import { contact, feet, floorGap, oppositeFront, serviceSpot, NET_Y, SAVE_LIFT, type Pt } from "./geometry";

export const T_WINDUP = 500;
export const T_REACT = 800;

export type RallyStage = "idle" | "windup" | "flight" | "rally" | "react" | "done";
export type GhostPose = "idle" | "windup" | "follow" | "brace" | "save" | "impact" | "block";
/** A blocker reaches toward the net by this much, so the hands meet the ball at the tape. */
export const BLOCK_LIFT = 8;

export interface Leg {
  kind: "serve" | "pass" | "set" | "attack" | "dig" | "counter" | "block" | "die";
  from: Pt; to: Pt; arc: number; dur: number;
  /** Timing curve. Default "smooth" eases in and out. A spike into a block arrives at full speed
   *  ("linear") and the rebound leaves the hands fast ("out"), so the turn at the net reads as a hit. */
  ease?: "smooth" | "linear" | "out";
  end: "carry" | "floor" | "die";
  /** Ghost poses while this leg is in the air. Keys are `${side}-${slot}`. */
  actors: Record<string, GhostPose>;
}

export const key = (side: Side, slot: Slot) => `${side}-${slot}`;
const jit = (p: Pt, plan: RallyPlan): Pt => ({ x: p.x + plan.landing.dx, y: p.y + plan.landing.dy });

export function buildLegs(plan: RallyPlan): Leg[] {
  const S = plan.serving, R = other(S);
  const L = { home: plan.setup.home, away: plan.setup.away };
  const pS = profile(L[S]), pR = profile(L[R]);
  const ev = plan.result.events;
  const pass = ev.find((e) => e.kind === "pass") as Extract<(typeof ev)[number], { kind: "pass" }>;
  const lane = pass.slot;
  const legs: Leg[] = [];

  const land = jit(feet(R, lane), plan);
  legs.push({
    kind: "serve", from: serviceSpot(S).hand, to: land, arc: 70, dur: 900, end: "carry",
    actors: { [key(S, 1)]: "follow", [key(R, lane)]: "brace" },
  });
  if (pass.quality === "shank") {
    legs.push({
      kind: "die", from: land, to: floorGap(land), arc: 22, dur: 450, end: "die",
      actors: { [key(R, lane)]: "impact" },
    });
    return legs;
  }
  const setter = contact(R, pR.setterSlot), hitter = contact(R, pR.hitterSlot);
  legs.push({ kind: "pass", from: land, to: setter, arc: 36, dur: 450, end: "carry",
    actors: { [key(R, lane)]: "save", [key(R, pR.setterSlot)]: "brace" } });
  legs.push({ kind: "set", from: setter, to: hitter, arc: 30, dur: 380, end: "carry",
    actors: { [key(R, pR.setterSlot)]: "save", [key(R, pR.hitterSlot)]: "windup" } });

  const attack = ev.find((e) => e.kind === "attack") as Extract<(typeof ev)[number], { kind: "attack" }>;
  const digger = contact(S, pS.diggerSlot);
  if (attack.result === "kill") {
    legs.push({ kind: "attack", from: hitter, to: floorGap(feet(S, 6)), arc: 12, dur: 380, end: "floor",
      actors: { [key(R, pR.hitterSlot)]: "windup", [key(S, 6)]: "impact" } });
  } else if (attack.result === "stuffed") {
    legs.push({ kind: "attack", from: hitter, to: floorGap({ x: hitter.x, y: NET_Y + (R === "home" ? 30 : -30) }), arc: 10, dur: 380, end: "floor",
      actors: { [key(R, pR.hitterSlot)]: "impact" } });
  } else {
    legs.push({ kind: "attack", from: hitter, to: digger, arc: 12, dur: 380, end: "carry",
      actors: { [key(R, pR.hitterSlot)]: "windup", [key(S, pS.diggerSlot)]: "brace" } });
    const dig = ev.find((e) => e.kind === "dig") as Extract<(typeof ev)[number], { kind: "dig" }>;
    if (dig.result === "floor") {
      legs.push({ kind: "dig", from: digger, to: floorGap(digger), arc: 8, dur: 300, end: "floor",
        actors: { [key(S, pS.diggerSlot)]: "impact" } });
    } else {
      const ch = contact(S, pS.hitterSlot);
      legs.push({ kind: "dig", from: digger, to: ch, arc: 40, dur: 420, end: "carry",
        actors: { [key(S, pS.diggerSlot)]: "save", [key(S, pS.hitterSlot)]: "windup" } });
      const counter = ev.find((e) => e.kind === "counter") as Extract<(typeof ev)[number], { kind: "counter" }>;
      if (counter.result === "scored") {
        legs.push({ kind: "counter", from: ch, to: floorGap(feet(R, 5)), arc: 14, dur: 420, end: "floor",
          actors: { [key(S, pS.hitterSlot)]: "windup", [key(R, 5)]: "impact" } });
      } else {
        // Blocked: the hitter swings from their own side, the ghost across the net reaches over the
        // tape and turns the ball straight back down onto the hitter's floor.
        const bSlot = oppositeFront(pS.hitterSlot);
        const towardR = R === "home" ? 1 : -1;
        const meet = { x: contact(R, bSlot).x, y: NET_Y - towardR * 3 };
        const down = floorGap({ x: meet.x, y: NET_Y - towardR * 40 });
        legs.push({ kind: "counter", from: ch, to: meet, arc: 10, dur: 340, end: "carry", ease: "linear",
          actors: { [key(S, pS.hitterSlot)]: "windup", [key(R, bSlot)]: "block" } });
        legs.push({ kind: "block", from: meet, to: down, arc: 8, dur: 380, end: "floor", ease: "out",
          actors: { [key(R, bSlot)]: "block", [key(S, pS.hitterSlot)]: "impact" } });
      }
    }
  }
  return legs;
}

export const legsTime = (legs: Leg[]) => legs.reduce((a, l) => a + l.dur, 0);
/** When the ball meets the floor. The result is revealed here; the finish effect plays on for T_REACT. */
export const landTime = (legs: Leg[]) => T_WINDUP + legsTime(legs);
export const totalTime = (legs: Leg[]) => landTime(legs) + T_REACT;

export interface ActorView { pose: GhostPose; lift: number; shake: number }
export interface RallyView {
  stage: RallyStage;
  showBall: boolean; ball: Pt; ballR: number; ballOpacity: number; shadow: Pt;
  /** 0..1 progress of the serve leg. */
  flightP: number;
  /** 0..1 how much of the serve arc is drawn. */
  trailP: number;
  /** 0..1 progress of the finish effect, and where it plays. */
  fxQ: number; fxAt: Pt;
  /** Where a block met the ball (null when the rally did not end on a block), and 0..1 of the contact flash. */
  blockAt: Pt | null; blockFlash: number;
  legIndex: number;
  actors: Record<string, ActorView>;
}

/**
 * The still mark of a block: a short streak back from the landing toward the hands at the net.
 * It covers only the last part of the rebound, so it stays above the hitter's name.
 */
export function reboundStreak(blockAt: Pt, landAt: Pt): { from: Pt; to: Pt } {
  const k = 0.4;
  return { from: { x: landAt.x + (blockAt.x - landAt.x) * k, y: landAt.y + (blockAt.y - landAt.y) * k }, to: landAt };
}
/** The finish effect plays where the ball actually lands. Floor legs already end on a clear spot. */
const fxOf = (last: Leg): Pt => (last.kind === "block" ? last.to : floorGap(last.to));
const smooth = (p: number) => p * p * (3 - 2 * p);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function stageOf(legs: Leg[], elapsed: number | null): RallyStage {
  if (elapsed === null) return "idle";
  if (elapsed >= totalTime(legs)) return "done";
  if (elapsed >= T_WINDUP + legsTime(legs)) return "react";
  if (elapsed < T_WINDUP) return "windup";
  return elapsed < T_WINDUP + legs[0]!.dur ? "flight" : "rally";
}

const liftOf = (k: string, pose: GhostPose) =>
  pose === "save" ? -SAVE_LIFT : pose === "block" ? (k.startsWith("home") ? -BLOCK_LIFT : BLOCK_LIFT) : 0;
const actorsOf = (poses: Record<string, GhostPose>, shakeAmp: number, t: number): Record<string, ActorView> =>
  Object.fromEntries(Object.entries(poses).map(([k, pose]) => [k, {
    pose, lift: liftOf(k, pose), shake: pose === "impact" ? Math.sin(t * 0.05) * shakeAmp : 0,
  }]));
const ease = (leg: Leg, p: number) =>
  leg.ease === "linear" ? p : leg.ease === "out" ? 1 - (1 - p) * (1 - p) : smooth(p);

export function viewAt(plan: RallyPlan, legs: Leg[], elapsed: number | null): RallyView {
  const stage = stageOf(legs, elapsed);
  const S = plan.serving;
  const hand = serviceSpot(S).hand;
  const last = legs[legs.length - 1]!;
  const base: RallyView = {
    stage, showBall: false, ball: hand, ballR: 5, ballOpacity: 1, shadow: hand,
    flightP: 0, trailP: 1, fxQ: 0, fxAt: fxOf(last), blockAt: last.kind === "block" ? last.from : null, blockFlash: 0,
    legIndex: -1, actors: {},
  };
  if (stage === "idle" || elapsed === null) return base;
  const e = Math.max(0, elapsed);

  if (stage === "windup") {
    const w = clamp01(e / T_WINDUP);
    return {
      ...base, showBall: true, ball: { x: hand.x, y: hand.y - 14 * Math.sin(Math.PI * w) }, ballR: 4.5,
      shadow: hand, trailP: 0, actors: actorsOf({ [key(S, 1)]: "windup" }, 0, e),
    };
  }

  const into = e - T_WINDUP;
  let acc = 0, idx = legs.length - 1, t = 1, raw = 1;
  if (stage === "flight" || stage === "rally") {
    for (let i = 0; i < legs.length; i++) {
      if (into < acc + legs[i]!.dur) { idx = i; raw = clamp01((into - acc) / legs[i]!.dur); t = ease(legs[i]!, raw); break; }
      acc += legs[i]!.dur;
    }
  }
  const leg = legs[idx]!;
  const gx = lerp(leg.from.x, leg.to.x, t), gy = lerp(leg.from.y, leg.to.y, t);
  const arcY = leg.arc * Math.sin(Math.PI * t);
  const serveP = idx === 0 ? t : 1;

  const q = stage === "done" ? 1 : stage === "react" ? clamp01((into - legsTime(legs)) / T_REACT) : 0;
  const dying = stage !== "flight" && stage !== "rally" && last.end === "die";
  return {
    ...base, stage, showBall: true,
    ball: { x: gx, y: gy - arcY }, ballR: 5 + (leg.arc / 70) * 3 * Math.sin(Math.PI * t) + (idx === 0 ? 0 : 0.5),
    ballOpacity: dying ? 1 - 0.75 * q : 1, shadow: { x: gx, y: gy },
    flightP: serveP, trailP: serveP, fxQ: q, fxAt: fxOf(last),
    blockFlash: leg.kind === "block" && (stage === "flight" || stage === "rally") ? 1 - clamp01(raw / 0.5) : 0, legIndex: idx,
    actors: actorsOf(leg.actors, stage === "done" ? 0 : 2.5 * (1 - q), e),
  };
}
