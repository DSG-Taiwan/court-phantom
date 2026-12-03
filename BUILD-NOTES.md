# How Court Phantom was built

## November 30, 2026

1. Kiro Crew coordinated the roles, fixture, and contract review. The team agreed on a seeded NCAA women's Division I simulation and a narrow first scenario. The root `.kiro` directory records the spec and shared decisions.
2. Crew's template workers could exchange messages but lacked the file and terminal tools needed for implementation. We moved the coding pass into Kiro IDE and kept Crew for coordination.
3. Kiro IDE produced the first TypeScript engine slice. Axel independently reran the suite and verified 22 passing assertions, including Hold, A's legal final substitution, and B's wrong-slot rejection. The Python reference suite separately passed 8 checks.
4. Kiro IDE produced the first React/Vite court pass and root `dev`, `build`, and `test:engine` scripts. Kiro reported Vite startup and a successful production build. Axel independently verified the HUD production build. The HUD uses a mirrored engine implementation and holds match state in memory. The 22 TypeScript assertions cover replay, Hold, and seeded eligibility. The Python reference covers repeat confirmation in memory. Consolidation against the shared engine, direct tablet playtesting, a real Kiro hook receipt, and IndexedDB/service-worker recovery are pending.

## Final pass

### Frozen coach simulator candidate

Kiro IDE turned the seeded court into a playable possession. A coach can move the serve target, inspect both benches, preview a legal ghost swap, simulate the rally, and replay the same scenario. The court shows the serve flight and distinct save and impact reactions. The committed home lineup is saved locally. The opponent bench is available for comparison; do not claim that its state survives an offline reload without a matching receipt.

The captured Kiro logs under `hud/screenshots/logs/` show a passing production build, 27 HUD tests, and seven Playwright cases at tablet portrait and landscape dimensions. Those cases cover the animated possession, replay, counter behavior, committed offline reload, and reduced motion. This is viewport emulation; physical tablet playback and judge access are separate checks.

Kiro Crew coordinated the contract and handoffs. Direct Kiro IDE sessions implemented the app when Crew template workers lacked write and command tools. Axel independently verified earlier engine and HUD checkpoints and returned concrete persistence and caching issues. The final automated results above are Kiro's captured evidence. A save-hook configuration exists; cite a hook execution only if the IDE event itself is recorded.

The Kiro IDE Free usage meter reached its cap during finalization. Kiro CLI showed available capacity, so we chose it as the fallback while the Kiroween credit request was being completed. Record the first successful CLI task, changed paths, and test results here before claiming any CLI implementation. Credit approval and redemption are unconfirmed.

The planned workflow is to independently test the integrated build, feed reproducible issues back into Kiro, and record its actual fixes and final test output. Record the exact revision before capturing the demo. Timeout handling is provisional and live statistical-device use remains unresolved.
