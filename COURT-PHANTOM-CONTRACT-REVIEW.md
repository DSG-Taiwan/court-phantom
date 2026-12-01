# Court Phantom contract review

Status: Axel proposal for Eddie’s written review. Build dispatch requires Axel’s final written sign-off and Doc’s explicit green light.

## Shared browser interface

The production engine is pure TypeScript. The Python fixture and its eight passing checks are reference evidence. The engine owns the shared types, and HUD and persistence consume them.

```typescript
type Slot = 1 | 2 | 3 | 4 | 5 | 6;
type PlayerId = string;
type Player = { id: PlayerId; liberoThisSet: boolean; barred: boolean };
type Substitution = { seq: number; slot: Slot; outgoing: PlayerId; incoming: PlayerId };
type MatchSnapshot = {
  revision: string;
  profile: "ncaa_women_di";
  context: "regular_season";
  lineup: Readonly<Record<Slot, PlayerId>>;
  startingLineup: Readonly<Record<Slot, PlayerId>>;
  roster: Readonly<Record<PlayerId, Player>>;
  rotationOffset: 0 | 1 | 2 | 3 | 4 | 5;
  substitutionCount: number;
  substitutionCap: number;
  history: readonly Substitution[];
  liberoOccupiedSlots: readonly Slot[];
  requestTiming: "before_set" | "after_completed_rally" | "closed";
  consecutiveRequestPending: boolean;
};
type Swap = { slot: Slot; outgoing: PlayerId; incoming: PlayerId };
type ConfirmSwap = { expected_revision: string; swap: Swap };
```

Preserve v1’s `EligibilityResult` and `HoldResult` field names. Use results tagged with `action: "hold"` or `action: "swap"`. Each swap result includes its proposed `Swap` and eligibility fields. Keep serve target zones separate from service-order slots. Preview and ranking read the snapshot without mutating it.

## Acceptance decisions

- Return exactly one Hold in every result set, including empty benches and sets where every swap is blocked.
- Validate roster membership, off-court status, and the outgoing player in the proposed slot. Use `libero_conflict` for an incoming libero or a libero replacing the target. Use `barred` for a barred player. Eddie to confirm stable reason codes for invalid player, already-on-court, and mismatched outgoing player.
- Keep the libero-free fixture. Add explicit negative cases for the two libero conflicts and a barred incoming player before integrated acceptance. Retain A legal at 15 used and zero remaining, and B blocked with `wrong_slot_reentry` at 14 used and one remaining.
- Confirm rechecks eligibility using the snapshot read inside the IndexedDB transaction. Store revision, lineup, count, and history together. A stale repeat returns a revision-mismatch error and leaves one new record. Test this against IndexedDB in the offline lane.
- Eddie to confirm request-timing state transitions, including timeout handling, against the chosen edition. The 14-entry log verifies lineup and slot history. Live statistical-device use remains an open rules question. Demo claims stay within simulation.

## Review-only handoff for Eddie and Crew lead

Eddie, reply with agreement or changes to the shared types, result codes, and request-timing transitions. Identify the exact document revision Axel should review. Crew lead, identify proposed owners for HUD, offline, and integration. Keep tasks 2–7 on hold while this review closes.
