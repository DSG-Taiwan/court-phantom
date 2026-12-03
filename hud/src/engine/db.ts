/**
 * Court Phantom — IndexedDB persistence layer.
 *
 * Database: "court-phantom-db"  version 1
 * Object store: "match"  keyPath: "id"  (singleton record, id = "current")
 *
 * The confirmSwap transaction satisfies the contract atomic-save requirement:
 *   1. Open a readwrite transaction on "match".
 *   2. Read the current record.
 *   3. Verify stored revision === expected_revision; throw RevisionMismatchError otherwise.
 *   4. Write the new revision, lineup, substitutionCount, and history in the same transaction.
 *
 * A second confirmSwap call with the same expected_revision (step 3) sees the
 * already-advanced revision and throws, leaving exactly one new record.
 *
 * Contract ref: COURT-PHANTOM-CONTRACT-V1.md §Repeat-confirm, §Persistence note.
 */

import type { Slot, PlayerId, SubHistoryEntry } from "./types";
import { RevisionMismatchError } from "./matchState";

// ---------------------------------------------------------------------------
// Stored shape
// ---------------------------------------------------------------------------

export interface PersistedMatch {
  id: "current";
  revision: string;
  lineup: Record<Slot, PlayerId>;
  substitutionCount: number;
  history: SubHistoryEntry[];
  savedAt: number; // Date.now()
}

// ---------------------------------------------------------------------------
// Open (or upgrade) the database
// ---------------------------------------------------------------------------

const DB_NAME = "court-phantom-db";
const DB_VERSION = 1;
const STORE = "match";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result);
    req.onerror = () => reject(req.error);
  });
}

// ---------------------------------------------------------------------------
// Load the persisted match (null if none saved yet)
// ---------------------------------------------------------------------------

export async function loadPersistedMatch(): Promise<PersistedMatch | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get("current");
    req.onsuccess = () => resolve((req.result as PersistedMatch) ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

// ---------------------------------------------------------------------------
// Atomic confirm-swap write
//
// Verifies expected_revision inside the same readwrite transaction before writing.
// Throws RevisionMismatchError synchronously if the stored revision differs.
// ---------------------------------------------------------------------------

export interface ConfirmSwapWriteParams {
  expected_revision: string;
  new_revision: string;
  lineup: Record<Slot, PlayerId>;
  substitutionCount: number;
  history: SubHistoryEntry[];
}

export async function persistConfirmSwap(params: ConfirmSwapWriteParams): Promise<void> {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);

    // Step 1: read current record
    const getReq = store.get("current");

    getReq.onsuccess = () => {
      const current = getReq.result as PersistedMatch | undefined;

      // Step 2: revision check inside the same transaction
      if (current !== undefined && current.revision !== params.expected_revision) {
        // Abort the transaction — no write happens
        tx.abort();
        reject(
          new RevisionMismatchError(params.expected_revision, current.revision)
        );
        return;
      }

      // Step 3: write new record atomically
      const record: PersistedMatch = {
        id: "current",
        revision: params.new_revision,
        lineup: params.lineup,
        substitutionCount: params.substitutionCount,
        history: params.history,
        savedAt: Date.now(),
      };
      store.put(record);
    };

    getReq.onerror = () => {
      tx.abort();
      reject(getReq.error);
    };

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      // Only reject if not already rejected by revision check above
      if (!(tx.error instanceof DOMException && tx.error.name === "AbortError")) {
        reject(tx.error);
      }
    };
    tx.onabort = () => {
      db.close();
      // Rejection already raised from getReq.onsuccess above for revision mismatch;
      // for other aborts surface the transaction error.
    };
  });
}

// ---------------------------------------------------------------------------
// Save a fresh snapshot (initial seed or reset — no revision check)
// ---------------------------------------------------------------------------

export async function persistSnapshot(record: Omit<PersistedMatch, "id" | "savedAt">): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ ...record, id: "current", savedAt: Date.now() });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

// ---------------------------------------------------------------------------
// Clear persisted match (for testing / reset)
// ---------------------------------------------------------------------------

export async function clearPersistedMatch(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete("current");
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
