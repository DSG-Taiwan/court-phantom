# Design

Build React and TypeScript in Vite. Keep a pure engine, a touch-first six-zone court, and persistence separate. Use IndexedDB for match state and a service worker for offline assets. Bundle assets locally.

Use NCAA women DI as the proposed first verified profile. Check Rules 10–13 using Court-Phantom-NCAA-Rules.md. Scope the first fixture to ordinary substitutions during a dead ball before service authorization. Represent roster, ordered service slots, rotation offset, server, target zone, substitution count, entry history and match revision. Store target zones separately from official slot positions. Match contexts are regular season, invitational, conference tournament and championship, with documented overrides only. Offer further profiles when validated.

The engine takes a match snapshot and proposed moves. Return eligibility with a reason and ranked estimates for legal moves. Keep in-system probability and ace/error avoidance as distinct seeded inputs. Use ordered lineup and front/back-row assignments for seeded rotation-unit strengths. Label estimates as fixture projections. Verify the swap again on confirmation and atomically save lineup and history against the expected revision, so retry or stale confirmation cannot charge twice.

Proposed fixture: 14 of 15 regular subs used. Incoming passer A can legally enter the target slot. Passer B has already entered at a different service-order slot and is blocked. Hold is always visible. Seed the current matchup to favor A and the following rotation to show a cost. Verify the lineup history is internally consistent before implementation. Do not claim a full NCAA rules engine from this fixture.
