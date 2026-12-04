/**
 * Court Phantom — Restart Demo against fake-indexeddb.
 *
 *   1. After Passer A is confirmed (no subs left), a restart writes the original scenario and gives a
 *      fresh match: one sub left, Casey OUT in slot 4. A reload loads that, and Passer A can be
 *      confirmed again.
 *   2. If the save fails, the restart throws and the confirmed match (in memory and saved) is untouched.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { DualMatchState } from "./dualMatch";
import { confirmSwapCore } from "./confirmSwapCore";
import { loadPersistedMatch, persistConfirmSwap, persistSnapshot } from "./db";
import { restartDemoCore, originalHomeRecord } from "./restartDemo";
import { HOME_SNAPSHOT, AWAY_SNAPSHOT } from "./fixture2";

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), writable: true, configurable: true });
  Object.defineProperty(globalThis, "IDBKeyRange", { value: IDBKeyRange, writable: true, configurable: true });
});

/** What the hook does on load: the saved record, over the shipped scenario. */
async function reload(): Promise<DualMatchState> {
  const p = await loadPersistedMatch();
  if (!p) return new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT);
  return new DualMatchState({ ...HOME_SNAPSHOT, revision: p.revision, lineup: p.lineup, substitutionCount: p.substitutionCount, history: p.history }, AWAY_SNAPSHOT);
}
async function confirmPasserA(dual: DualMatchState) {
  const ms = dual.getHomeLiveState();
  return confirmSwapCore(ms, dual.getHomeBaseSnapshot(), ms.revision, "p_A", persistConfirmSwap, 4);
}
const left = (d: DualMatchState) => { const s = d.getSnapshot("home"); return s.substitutionCap - s.substitutionCount; };

describe("Restart Demo", () => {
  it("confirm Passer A, restart, reload, and Passer A can be confirmed again", async () => {
    await persistSnapshot(originalHomeRecord());
    const first = await reload();
    await confirmPasserA(first);
    expect(left(first)).toBe(0);
    expect(first.getSnapshot("home").lineup[4]).toBe("p_A");

    const fresh = await restartDemoCore();
    expect(left(fresh)).toBe(1);
    expect(fresh.getSnapshot("home").lineup[4]).toBe("p_OUT");
    expect(fresh.getSnapshot("away")).toEqual(new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT).getSnapshot("away"));
    const saved = await loadPersistedMatch();
    expect({ revision: saved!.revision, lineup: saved!.lineup, substitutionCount: saved!.substitutionCount, history: saved!.history })
      .toEqual(originalHomeRecord());

    const again = await reload();
    expect(left(again)).toBe(1);
    expect(again.getSnapshot("home").lineup[4]).toBe("p_OUT");
    await confirmPasserA(again);
    expect(left(again)).toBe(0);
    expect((await loadPersistedMatch())!.lineup[4]).toBe("p_A");
  });

  it("the shipped scenario is never changed by a confirm, so a restart always restores it", async () => {
    const before = JSON.stringify(HOME_SNAPSHOT);
    await persistSnapshot(originalHomeRecord());
    await confirmPasserA(await reload());
    expect(JSON.stringify(HOME_SNAPSHOT)).toBe(before);
    expect(originalHomeRecord().lineup[4]).toBe("p_OUT");
  });

  it("if the save fails, it throws and the current match stays as it was", async () => {
    await persistSnapshot(originalHomeRecord());
    const current = await reload();
    await confirmPasserA(current);
    const savedBefore = await loadPersistedMatch();
    await expect(restartDemoCore(() => Promise.reject(new Error("QuotaExceededError")))).rejects.toThrow("QuotaExceededError");
    expect(left(current)).toBe(0);
    expect(current.getSnapshot("home").lineup[4]).toBe("p_A");
    expect(await loadPersistedMatch()).toEqual(savedBefore);
  });
});
