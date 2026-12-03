/**
 * Court Phantom — confirmSwapCore integration tests.
 *
 * Uses fake-indexeddb to run the full IDB write path in-process without a browser.
 * Each test gets a fresh IDBFactory instance so stores never bleed between tests.
 *
 * Tests:
 *   1. Happy path — confirm A enters slot 4; IDB record reflects
 *      count=15, subs_remaining=0, history.length=15, slot 4 = p_A.
 *   2. IDB write failure — persistFn is stubbed to reject; live lineup must
 *      remain at the pre-swap state (p_OUT in slot 4, count=14).
 *   3. Double-confirm idempotency — second call with same expected_revision
 *      throws RevisionMismatchError; count stays 15, history stays 15.
 *   4. Offline reload simulation — seed IDB with post-swap state, reconstruct
 *      MatchState from it, verify count=15 and slot 4 = p_A.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";

import { MatchState, RevisionMismatchError } from "./matchState";
import { confirmSwapCore } from "./confirmSwapCore";
import { FIXTURE_SNAPSHOT } from "./fixture";
import {
  loadPersistedMatch,
  persistConfirmSwap,
  persistSnapshot,
} from "./db";
import type { ConfirmSwapWriteParams } from "./db";

// ---------------------------------------------------------------------------
// Wire fake-indexeddb into the global scope before each test.
// A new IDBFactory instance per test gives each test a clean, isolated database.
// ---------------------------------------------------------------------------

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", {
    value: new IDBFactory(),
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "IDBKeyRange", {
    value: IDBKeyRange,
    writable: true,
    configurable: true,
  });
});

// ---------------------------------------------------------------------------
// Helper: build a MatchState at the fixture's displayed state (count=14).
// ---------------------------------------------------------------------------

function makeMatchState(): MatchState {
  return new MatchState(FIXTURE_SNAPSHOT);
}

// ---------------------------------------------------------------------------
// 1. Happy path — confirm A, verify IDB record and live state.
// ---------------------------------------------------------------------------

describe("confirmSwapCore — happy path", () => {
  it("persists count=15, subs_remaining=0, slot4=p_A, exactly one new history record", async () => {
    const ms = makeMatchState();

    // Seed the fixture into IDB first (simulates what useMatchState does on first visit).
    await persistSnapshot({
      revision: FIXTURE_SNAPSHOT.revision,
      lineup: { ...FIXTURE_SNAPSHOT.lineup },
      substitutionCount: FIXTURE_SNAPSHOT.substitutionCount,
      history: [...FIXTURE_SNAPSHOT.history],
    });

    const result = await confirmSwapCore(
      ms,
      FIXTURE_SNAPSHOT,
      "fixture-v1",
      "p_A",
      persistConfirmSwap,
    );

    // Return value
    expect(result.substitution_count).toBe(15);
    expect(result.subs_remaining).toBe(0);
    expect(result.history_length).toBe(15);
    expect(result.revision).toBe("fixture-v1-after-swap");

    // Live in-memory state
    expect(ms.substitutionCount).toBe(15);
    expect(ms.lineup[4]).toBe("p_A");
    expect(ms.history).toHaveLength(15);
    expect(ms.revision).toBe("fixture-v1-after-swap");

    // IDB persisted record
    const persisted = await loadPersistedMatch();
    expect(persisted).not.toBeNull();
    expect(persisted!.substitutionCount).toBe(15);
    expect(persisted!.lineup[4]).toBe("p_A");
    expect(persisted!.history).toHaveLength(15);
    expect(persisted!.revision).toBe("fixture-v1-after-swap");

    // Exactly one new history entry beyond the fixture's 14
    const newEntry = persisted!.history[14]!;
    expect(newEntry.seq).toBe(15);
    expect(newEntry.slot).toBe(4);
    expect(newEntry.player_out).toBe("p_OUT");
    expect(newEntry.player_in).toBe("p_A");
  });
});

// ---------------------------------------------------------------------------
// 2. IDB write failure — live lineup must stay at pre-swap state.
// ---------------------------------------------------------------------------

describe("confirmSwapCore — IDB write failure", () => {
  it("leaves live lineup unchanged when persistFn rejects", async () => {
    const ms = makeMatchState();

    const preSwapLineup4 = ms.lineup[4];       // "p_OUT"
    const preSwapCount   = ms.substitutionCount; // 14
    const preSwapRev     = ms.revision;          // "fixture-v1"

    // Stub persistFn to simulate an IDB quota/abort error.
    const failingPersist = (_params: ConfirmSwapWriteParams): Promise<void> =>
      Promise.reject(new DOMException("QuotaExceededError", "QuotaExceededError"));

    await expect(
      confirmSwapCore(ms, FIXTURE_SNAPSHOT, "fixture-v1", "p_A", failingPersist)
    ).rejects.toThrow("QuotaExceededError");

    // Live state must be entirely unchanged.
    expect(ms.lineup[4]).toBe(preSwapLineup4);   // still p_OUT
    expect(ms.substitutionCount).toBe(preSwapCount); // still 14
    expect(ms.revision).toBe(preSwapRev);           // still "fixture-v1"
    expect(ms.history).toHaveLength(14);
  });
});

// ---------------------------------------------------------------------------
// 3. Double-confirm idempotency — second call throws, count stays 15.
// ---------------------------------------------------------------------------

describe("confirmSwapCore — double confirm", () => {
  it("second call with same expected_revision throws RevisionMismatchError; count stays 15", async () => {
    const ms = makeMatchState();

    await persistSnapshot({
      revision: FIXTURE_SNAPSHOT.revision,
      lineup: { ...FIXTURE_SNAPSHOT.lineup },
      substitutionCount: FIXTURE_SNAPSHOT.substitutionCount,
      history: [...FIXTURE_SNAPSHOT.history],
    });

    // First call succeeds.
    await confirmSwapCore(ms, FIXTURE_SNAPSHOT, "fixture-v1", "p_A", persistConfirmSwap);

    expect(ms.substitutionCount).toBe(15);
    expect(ms.history).toHaveLength(15);

    // Second call with the same expected_revision must throw RevisionMismatchError.
    await expect(
      confirmSwapCore(ms, FIXTURE_SNAPSHOT, "fixture-v1", "p_A", persistConfirmSwap)
    ).rejects.toThrow(RevisionMismatchError);

    // State unchanged by the rejected second call.
    expect(ms.substitutionCount).toBe(15);
    expect(ms.history).toHaveLength(15);
    expect(ms.lineup[4]).toBe("p_A");
  });
});

// ---------------------------------------------------------------------------
// 4. Offline reload simulation — hydrate MatchState from IDB persisted record.
// ---------------------------------------------------------------------------

describe("offline reload — hydrate from IDB", () => {
  it("reconstructed MatchState has count=15, slot4=p_A, history.length=15, zero remaining", async () => {
    // First session: seed fixture + confirm A.
    const ms1 = makeMatchState();
    await persistSnapshot({
      revision: FIXTURE_SNAPSHOT.revision,
      lineup: { ...FIXTURE_SNAPSHOT.lineup },
      substitutionCount: FIXTURE_SNAPSHOT.substitutionCount,
      history: [...FIXTURE_SNAPSHOT.history],
    });
    await confirmSwapCore(ms1, FIXTURE_SNAPSHOT, "fixture-v1", "p_A", persistConfirmSwap);

    // "Reload": load persisted record and rebuild MatchState from it.
    const persisted = await loadPersistedMatch();
    expect(persisted).not.toBeNull();

    const ms2 = new MatchState({
      ...FIXTURE_SNAPSHOT,
      revision: persisted!.revision,
      lineup: persisted!.lineup,
      substitutionCount: persisted!.substitutionCount,
      history: persisted!.history,
    });

    // Axel acceptance checks on the reloaded state.
    expect(ms2.substitutionCount).toBe(15);
    expect(ms2.substitutionCap - ms2.substitutionCount).toBe(0); // zero remaining
    expect(ms2.lineup[4]).toBe("p_A");
    expect(ms2.history).toHaveLength(15);
    // Exactly one new record beyond the fixture's 14.
    expect(ms2.history[14]!.player_in).toBe("p_A");
    expect(ms2.history[14]!.slot).toBe(4);
    expect(ms2.history[14]!.seq).toBe(15);
  });
});
