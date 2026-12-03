# Court Phantom — offline and IDB failure verification protocol

Run these steps against the production build (`npm run build` then `npm run preview`
at the project root). Use a **clean browser profile** or an Incognito window for
each scenario so there is no residual cache or IndexedDB state.

**Run command:** `npm run preview` from `O:\OneDrive\Documents\ChatGPT\HACK\court-phantom`
(opens at `http://localhost:4173/`)

---

## Scenario A — offline reload after one online load

**What it checks:** SW caches the full shell on first visit; a network-disabled
reload of the same `/` navigation URL returns the precached `index.html`;
the app re-hydrates match state from IndexedDB; the confirmed substitution
survives the round-trip.

### Steps

1. Open a fresh Incognito window. Navigate to `http://localhost:4173/`.
2. Open DevTools → Application → Service Workers. Confirm the SW is listed and
   its status shows **activated and running**. If it shows "waiting to activate",
   click **skipWaiting**.
3. Open Application → IndexedDB → `court-phantom-db` → `match`. Confirm one
   record with `id: "current"`, `revision: "fixture-v1"`, `substitutionCount: 14`.
4. In the HUD, select Passer A, then click **Confirm substitution**.
5. Confirm the toast appears and the header badge changes to `fixture-v1-after-swap`.
6. Refresh the IndexedDB view (click the refresh icon). Confirm:
   - `revision: "fixture-v1-after-swap"`
   - `substitutionCount: 15`
   - `history` array length: 15
   - `lineup[4]: "p_A"`
7. In DevTools → Network, check **Offline**.
8. Reload the page (`Ctrl+R` or `F5`). The page must load without a network error.

### Expected result

- The page loads from the SW cache (Network panel shows `(ServiceWorker)` or
  `(disk cache)` for `index.html`, `index-*.js`, `index-*.css`).
- The HUD displays with the header badge showing `fixture-v1-after-swap`.
- Slot 4 shows Passer A as confirmed.
- Sub counter shows **15 / 15**.
- The recommendation panel shows the confirmed state (no Confirm button visible).

### Pass / Fail criteria

| Check | Pass condition |
|---|---|
| Page loads offline | No browser error page; HUD renders |
| Revision badge | `fixture-v1-after-swap` |
| Slot 4 player | `p_A` (Passer A) |
| Sub count | 15 used, 0 remaining |
| History record count | 15 (verify in IDB view) |
| Exactly one new entry | `history[14].player_in === "p_A"`, `slot === 4`, `seq === 15` |

---

## Scenario B — IDB write failure leaves live lineup unchanged

This scenario is fully covered by the automated Vitest test
`confirmSwapCore — IDB write failure` (see `src/engine/confirmSwapCore.test.ts`).
The test injects a rejecting `persistFn` and asserts:

- `ms.lineup[4]` remains `"p_OUT"` (not `"p_A"`)
- `ms.substitutionCount` remains `14`
- `ms.revision` remains `"fixture-v1"`
- `ms.history.length` remains `14`

For a manual smoke-check in the browser using DevTools:

1. Open Application → IndexedDB. Right-click the `match` object store → **Clear**.
   This simulates a full quota failure on the first write.
2. In Application → Service Workers, check **Bypass for network** so the page
   loads fresh each time.
3. Reload. The app shows the fixture state (no confirmed swap).
4. Open the Console. Paste and run:
   ```js
   // Temporarily break indexedDB.open so the transaction fails
   const real = indexedDB.open.bind(indexedDB);
   indexedDB.open = (...args) => {
     const req = real(...args);
     req.onsuccess = null;
     req.onerror = null;
     setTimeout(() => req.dispatchEvent(new Event("error")), 0);
     return req;
   };
   ```
5. Click **Confirm substitution** for Passer A.
6. The error banner should appear: "Stale revision — ..." or the IDB error message.
7. Verify the HUD still shows `p_OUT` in slot 4 and `14 / 15` on the sub counter.
   The confirmed toast must NOT appear.

**Note:** The automated test at step 2 of `confirmSwapCore` (`await persistFn(...)`)
is the definitive gate. The manual DevTools path above is a secondary illustration.
The Vitest result is the acceptance evidence for this check.

---

## Automated test results (from last `npm run test:all`)

```
engine contract tests:  22 passed, 0 failed
double-confirm smoke:   PASS — count=15, history=15, one new record
hud vitest suite:       4 passed, 0 failed
  ✓ happy path: count=15, slot4=p_A, one new IDB record
  ✓ IDB write failure: live lineup unchanged (p_OUT, count=14)
  ✓ double confirm: RevisionMismatchError thrown, count stays 15
  ✓ offline reload: reconstructed MatchState count=15, slot4=p_A, zero remaining
```
