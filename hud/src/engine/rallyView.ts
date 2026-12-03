/**
 * Court Phantom — rally timeline (pure).
 *
 * viewAt(plan, elapsed, …) returns exactly what to draw at a moment in the
 * rally: where the ball is, which pose each ghost holds, how far the finish
 * effect has played. The DualCourtSVG calls it once per frame. Reduced motion
 * simply asks for the final frame (elapsed = T_TOTAL), so the static view is
 * the same picture the animation ends on.
 */

import type { RallyPlan } from "./rally";

export const T_WINDUP = 500;
export const T_FLIGHT = 1000;
export const T_REACT = 900;
export const T_TOTAL = T_WINDUP + T_FLIGHT + T_REACT;

export type RallyStage = "idle" | "windup" | "flight" | "react" | "done";
export type GhostPose = "idle" | "windup" | "follow" | "brace" | "save" | "impact";
export type Pt = { x: number; y: number };

export function stageAt(elapsed: number | null): RallyStage {
  if (elapsed === null) return "idle";
  if (elapsed >= T_TOTAL) return "done";
  if (elapsed >= T_WINDUP + T_FLIGHT) return "react";
  if (elapsed >= T_WINDUP) return "flight";
  return "windup";
}

export interface RallyView {
  stage: RallyStage;
  /** Where the ball lands (server-to-receiver flight ends here). */
  landing: Pt;
  showBall: boolean;
  ball: Pt;
  ballR: number;
  ballOpacity: number;
  /** Flat shadow under the ball. */
  shadow: Pt;
  /** 0..1 progress of the serve flight, for tests and the trail. */
  flightP: number;
  /** 0..1 how much of the trail to draw. */
  trailP: number;
  /** 0..1 progress of the finish effect. */
  fxQ: number;
  serverPose: GhostPose;
  receiverPose: GhostPose;
  receiverLift: number;
  receiverShake: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (p: number) => p * p * (3 - 2 * p);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function viewAt(
  plan: RallyPlan, elapsed: number | null, server: Pt, receiver: Pt, setter: Pt,
): RallyView {
  const stage = stageAt(elapsed);
  const landing: Pt = { x: receiver.x + plan.landing.dx, y: receiver.y + plan.landing.dy };
  const base: RallyView = {
    stage, landing, showBall: false, ball: server, ballR: 5, ballOpacity: 1,
    shadow: server, flightP: 0, trailP: 1, fxQ: 0,
    serverPose: "idle", receiverPose: "idle", receiverLift: 0, receiverShake: 0,
  };
  if (stage === "idle" || elapsed === null) return base;

  const e = Math.max(0, elapsed);

  if (stage === "windup") {
    const w = clamp01(e / T_WINDUP);
    return {
      ...base, showBall: true,
      ball: { x: server.x, y: server.y - 10 * Math.sin(Math.PI * w) },
      ballR: 4.5, shadow: server, trailP: 0, serverPose: "windup",
    };
  }

  const p = smooth(clamp01((e - T_WINDUP) / T_FLIGHT));
  const q = clamp01((e - T_WINDUP - T_FLIGHT) / T_REACT);

  if (stage === "flight") {
    const gx = lerp(server.x, landing.x, p);
    const gy = lerp(server.y, landing.y, p);
    return {
      ...base, showBall: true,
      ball: { x: gx, y: gy - 70 * Math.sin(Math.PI * p) },
      ballR: 5 + 3 * Math.sin(Math.PI * p),
      shadow: { x: gx, y: gy },
      flightP: p, trailP: p,
      serverPose: "follow", receiverPose: "brace",
    };
  }

  // react + done share one formula; done is q = 1, so the static frame is the last animated frame.
  const qq = stage === "done" ? 1 : q;
  if (plan.finish === "save") {
    const s = smooth(qq);
    const bx = lerp(landing.x, setter.x, s);
    const by = lerp(landing.y, setter.y, s) - 40 * Math.sin(Math.PI * s);
    return {
      ...base, showBall: true, ball: { x: bx, y: by }, ballR: 5.5, ballOpacity: 1,
      shadow: { x: bx, y: lerp(landing.y, setter.y, s) },
      flightP: 1, trailP: 1, fxQ: qq,
      serverPose: "idle", receiverPose: "save",
      receiverLift: -7 * Math.min(1, qq * 3), receiverShake: 0,
    };
  }
  const bounce = Math.abs(Math.sin(Math.PI * 2 * qq)) * 22 * (1 - qq);
  const bx = lerp(landing.x, landing.x - 30, qq);
  const by = lerp(landing.y, landing.y + 34, qq) - bounce;
  return {
    ...base, showBall: true, ball: { x: bx, y: by }, ballR: 5, ballOpacity: 1 - 0.75 * qq,
    shadow: { x: bx, y: lerp(landing.y, landing.y + 34, qq) },
    flightP: 1, trailP: 1, fxQ: qq,
    serverPose: "idle", receiverPose: "impact",
    receiverLift: 0,
    receiverShake: stage === "done" ? 0 : Math.sin(qq * 42) * 3 * (1 - qq),
  };
}
