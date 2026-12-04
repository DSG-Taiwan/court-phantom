/**
 * Court Phantom — court geometry (pure). One court, one coordinate system.
 *
 * Top to bottom:
 *   Midnight Mob service band (behind their end line; the whole toss stays inside the view)
 *   ── far end line ──  away back row · away front row  ═ net ═  home front row · home back row  ── near end line ──
 *   Home service band (behind our end line; the toss rises toward the court but stays behind the line)
 *   (The benches are drawn beside the court, not on it: see Benches.tsx.)
 *
 * Slot layout, seen from the coach's seat. Each team faces the net:
 *   home  front 4 3 2   back 5 6 1      (slot 1 is back-right)
 *   away  front 2 3 4   back 1 6 5      (their right is our left, so slot 1 is back-left)
 */
import type { Slot } from "./types";
import type { Side } from "./roster";

export const W = 340;
export const ROW_H = 90;
export const COL_W = W / 3;

/** Service bands. */
export const SERVER_SCALE = 0.85;
export const AWAY_SERVER_Y = 64;
export const COURT_TOP = 116;
export const NET_Y = COURT_TOP + 2 * ROW_H + 2;
export const COURT_BOTTOM = NET_Y + 2 + 2 * ROW_H;
export const HOME_SERVER_Y = COURT_BOTTOM + 20;
/**
 * The drawn area. The benches live outside the court drawing (Benches.tsx), so the view is just the
 * court and both service bands: from above the Mob server's toss to below the Home server.
 */
export const VIEW_TOP = 34;
export const VIEW_BOTTOM = COURT_BOTTOM + 72;
export const VIEW_H = VIEW_BOTTOM - VIEW_TOP;

/** Where a ghost sits inside its cell. Chosen so the idle bounce and a save lift stay inside the end lines. */
export const GHOST_SCALE = 0.85;
export const GHOST_TOP = 8;          // figure top, in cell units
export const GHOST_H = 52 * GHOST_SCALE;
export const FEET_Y = 54;            // ring / ball meets the floor
export const CONTACT_Y = 34;         // hands
export const NAME_Y = 73;            // name baseline (clears the ring under the feet)
export const NOTE_Y = 84;            // second line under a name (clears the net tape on the away front row)
export const BOB = 2.2;              // idle bounce, upward
export const SAVE_LIFT = 3.5;        // a save lifts the ghost a little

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

/**
 * The front-row slot across the net in the same column: who blocks a front-row hitter.
 * Home front 4 3 2 faces away front 2 3 4, so the map is its own inverse.
 */
export function oppositeFront(slot: Slot): Slot {
  return ({ 2: 4, 3: 3, 4: 2 } as Partial<Record<Slot, Slot>>)[slot] ?? 3;
}
export const centre = (c: Cell): Pt => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
/** Where a player's feet are: where a ball meets the floor. */
export const feet = (side: Side, slot: Slot): Pt => { const c = cell(side, slot); return { x: c.x + c.w / 2, y: c.y + FEET_Y }; };
/** Where a player's hands are: where a ball is played. */
export const contact = (side: Side, slot: Slot): Pt => { const c = cell(side, slot); return { x: c.x + c.w / 2, y: c.y + CONTACT_Y }; };

/**
 * A clear spot on the floor near p, for the impact effect: on the nearest inner column boundary
 * (between two ghosts) at body height, above the names. Nothing stands there.
 */
export function floorGap(p: Pt): Pt {
  const inAway = p.y < NET_Y;
  const rowTop = inAway
    ? (p.y < NET_Y - 2 - ROW_H ? COURT_TOP : NET_Y - 2 - ROW_H)
    : (p.y < NET_Y + 2 + ROW_H ? NET_Y + 2 : NET_Y + 2 + ROW_H);
  const x = Math.abs(p.x - COL_W) <= Math.abs(p.x - 2 * COL_W) ? COL_W : 2 * COL_W;
  return { x, y: rowTop + 30 };
}

/** Ghost figure drawing box is 40 x 52. The serving hand is the raised arm tip in the windup pose. */
export const HAND_LOCAL: Pt = { x: 36, y: 1 };

export interface ServiceSpot {
  /** Top-left of the server figure. */
  x: number; y: number; scale: number;
  /** Where the ball leaves the server's hand. */
  hand: Pt;
  /** Name, beside the server, toward the middle of the court. */
  name: { x: number; y: number; anchor: "start" | "end" };
}

/** The server stands in line with their slot-1 column, outside the court, behind their own end line. */
export function serviceSpot(side: Side): ServiceSpot {
  const cx = centre(cell(side, 1)).x;
  const x = cx - 20 * SERVER_SCALE;
  const y = side === "away" ? AWAY_SERVER_Y : HOME_SERVER_Y;
  const inward = cx < W / 2;
  return {
    x, y, scale: SERVER_SCALE,
    hand: { x: x + HAND_LOCAL.x * SERVER_SCALE, y: y + HAND_LOCAL.y * SERVER_SCALE },
    name: { x: inward ? cx + 26 : cx - 26, y: y + 30, anchor: inward ? "start" : "end" },
  };
}

/** True when the point is outside the court, behind that side's end line. */
export function behindEndLine(side: Side, p: Pt): boolean {
  return side === "away" ? p.y < COURT_TOP : p.y > COURT_BOTTOM;
}
