/**
 * Court Phantom — restart the demo (pure apart from the injected save).
 *
 * Save first, then reset: the original scenario is written to IndexedDB, and only when that write
 * succeeds does the caller get a fresh match to show. If the write fails, this throws and the caller
 * keeps the current match untouched, so the screen never disagrees with what a reload would load.
 */
import { DualMatchState } from "./dualMatch";
import { persistSnapshot, type PersistedMatch } from "./db";
import { HOME_SNAPSHOT, AWAY_SNAPSHOT } from "./fixture2";

export type SaveSnapshot = (record: Omit<PersistedMatch, "id" | "savedAt">) => Promise<void>;

/** The scenario as shipped: Casey OUT in slot 4, one Home sub left, the original revision. */
export function originalHomeRecord(): Omit<PersistedMatch, "id" | "savedAt"> {
  return {
    revision: HOME_SNAPSHOT.revision,
    lineup: { ...HOME_SNAPSHOT.lineup },
    substitutionCount: HOME_SNAPSHOT.substitutionCount,
    history: [...HOME_SNAPSHOT.history],
  };
}

export async function restartDemoCore(save: SaveSnapshot = persistSnapshot): Promise<DualMatchState> {
  await save(originalHomeRecord());
  return new DualMatchState(HOME_SNAPSHOT, AWAY_SNAPSHOT);
}
