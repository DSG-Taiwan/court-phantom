/**
 * Court Phantom — court geometry (pure). One court, one coordinate system.
 *
 * Away half on top, home half below, a service band behind each end line.
 * Slot layout, seen from the coach's seat. Each team faces the net:
 *   home  front 4 3 2   back 5 6 1      (right-back, slot 1, is on the right)
 *   away  front 2 3 4   back 1 6 5      (their right is our left, so slot 1 is back-left)
 *
 * The active server stands in the service band, BEHIND their own end line, and the ball
 * leaves their hand. That hand point is computed from the figure, not from a cell centre.
 */
import type { Slot } from "./types";
import type { Side } from "./roster";

export const W = 340;
export const COURT_TOP = 92;
export const ROW_H = 90;
export const COL_W = W / 3;
export const NET_Y = COURT_TOP + 2 * ROW_H + 2;
export const COURT_BOTTOM = NET_Y + 2 + 2 * ROW_H;
export const H = COURT_BOTTOM + 96;

export type Pt = { x: number; y: number };
export type Cell = { x: number; y: number; w: number; h: number };

const HOME_COL: Record<Slot, number> = { 4: 0, 3: 1, 2: 2, 5: 0, 6: 1, 1: 2 };
const AWAY_COL: Record<Slot, number> = { 2: 0, 3: 1, 4: 2, 1: 0, 6: 1, 5: 2 };
const FRONT: Slot[] = [2, 3, 4];

export function cell(side: Side, slot: Slot): Cell {
  const front = FRONT.includes(slot);
  if (side === "home") {
    return { x: HOME_COL[slot] * COL_W, y: front ? NET_Y + 2 : NET_Y + 2 + ROW_H, w: COL_W, h: ROW_H };
  }
  return { x: AWAY_COL[slot] * COL_W, y: front ? NET_Y - 2 - ROW_H : NET_Y - 2 - 2 * ROW_H, w: COL_W, h: ROW_H };
}

export const centre = (c: Cell): Pt => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
/** Where a player's feet are: where a ball meets the floor. */
export const feet = (side: Side, slot: Slot): Pt => { const c = cell(side, slot); return { x: c.x + c.w / 2, y: c.y + 50 }; };
/** Where a player's hands are: where a ball is played. */
export const contact = (side: Side, slot: Slot): Pt => { const c = cell(side, slot); return { x: c.x + c.w / 2, y: c.y + 34 }; };

/** Ghost figure drawing box is 40 x 52. The serving hand is the raised arm tip in the windup pose. */
export const HAND_LOCAL: Pt = { x: 36, y: 1 };
export const SERVER_SCALE = 0.85;

export interface ServiceSpot {
  /** Top-left of the server figure. */
  x: number; y: number; scale: number;
  /** Where the ball leaves the server's hand. */
  hand: Pt;
  /** Name plate top. */
  plateY: number;
}

/** The server stands in line with their slot-1 column, outside the court, behind their own end line. */
export function serviceSpot(side: Side): ServiceSpot {
  const cx = centre(cell(side, 1)).x;
  const x = cx - 20 * SERVER_SCALE;
  // Far enough back that the toss (which rises up the screen) stays behind the end line for both teams.
  const y = side === "away" ? 18 : COURT_BOTTOM + 24;
  return {
    x, y, scale: SERVER_SCALE,
    hand: { x: x + HAND_LOCAL.x * SERVER_SCALE, y: y + HAND_LOCAL.y * SERVER_SCALE },
    plateY: y + 46,
  };
}

/** True when the point is outside the court, behind that side's end line. */
export function behindEndLine(side: Side, p: Pt): boolean {
  return side === "away" ? p.y < COURT_TOP : p.y > COURT_BOTTOM;
}
