/** Court Phantom — shared court geometry (one court, one coordinate system). */
import type { Slot } from "../engine/types";

export const W = 340;
export const H = 500;
export const NET_Y = 240;
export const ROW_H = 90;
export const COL_W = W / 3;

export type Cell = { x: number; y: number; w: number; h: number };

/** Home half, bottom. Front row 4,3,2 left to right; back row 5,6,1. */
export function homeCell(slot: Slot): Cell {
  const col = ({ 4: 0, 3: 1, 2: 2, 5: 0, 6: 1, 1: 2 } as Record<Slot, number>)[slot];
  const front = ([4, 3, 2] as Slot[]).includes(slot);
  return { x: col * COL_W, y: front ? NET_Y + 2 : NET_Y + 2 + ROW_H, w: COL_W, h: ROW_H };
}

/** Away half, top, mirrored so it reads from the coach's seat. */
export function awayCell(slot: Slot): Cell {
  const col = ({ 3: 0, 2: 1, 1: 2, 4: 0, 5: 1, 6: 2 } as Record<Slot, number>)[slot];
  const front = ([3, 2, 1] as Slot[]).includes(slot);
  return { x: col * COL_W, y: front ? NET_Y - 2 - ROW_H : NET_Y - 2 - 2 * ROW_H, w: COL_W, h: ROW_H };
}

export const cc = (c: Cell) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
