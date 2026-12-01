---
inclusion: always
---
# Frozen MVP contract decisions

The November 30 Crew exchange records Eddie and Axel's agreement on contract v1 and its TypeScript review amendments. Where the copied review documents still say proposed, use the decisions below.

- The browser engine is pure TypeScript. The Python code is reference evidence.
- Keep three request states: `before_set`, `after_completed_rally`, and `closed`. Document the pre-authorization window under `after_completed_rally`.
- `timeout_complete` clears `consecutiveRequestPending` only. This behavior is provisional and the rule citation is unverified. The demo is a simulation.
- Hold appears exactly once, including empty and all-blocked result sets. Timing and consecutive-request banners disable swap confirmation. `revision_mismatch` is a commit error.
- Use `invalid_player`, `already_on_court`, `mismatched_outgoing`, `libero_conflict`, `barred`, `wrong_slot_reentry`, and `cap_exceeded` for swap eligibility. Use `timing_closed` and `consecutive_request_pending` at request level.
