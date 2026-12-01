# Court Phantom — today's build lanes

| Owner | Build lane | Handoff |
| --- | --- | --- |
| Eddie / Claude | Verify NCAA profile, own seeded fixture, rules, ranking and engine tests. | Share frozen contract, fixture outcomes and test log with Axel and Kiro. |
| Axel / Codex | Coordinate the contract, review test coverage, and independently verify the integrated revision. | Report pass/fail for legal and blocked moves, repeat confirmation, tablet usability and offline reload. |
| Kiro HUD | Implement court, serve target, recommendation, phantom preview and reduced motion. Own UI files. | Demonstrate the legal and blocked choices against the fixture. |
| Kiro offline | Implement local persistence and service worker. Own persistence and cache files. | Demonstrate reconnect-free reload and idempotent confirmation. |
| Kiro Crew lead | Start the spec, coordinate dependencies, integrate patches and produce a runnable build. | Give Axel the revision and local run command. Capture integration and Kiro hook evidence. |
| Doc | Confirm scope, playtest, accept, and authorize submission. | Decide what ships after the test report. |

Run task 1 first. After the contract and fixture are agreed, split tasks 2–4 by the file ownership above. Merge only after the branches agree on the same types and fixture. Today's test gate is task 5. Hold the separate game work until the coaching flow is playable.

Start prompt for Kiro: Read the team steering, this lane sheet, and the Court Phantom MVP spec. Load the workspace Axel and Eddie custom agents if available. Have Eddie verify the fixture while Axel prepares acceptance checks. Assign HUD and offline work to separate Kiro workers after the contract is agreed. Integrate the first playable slice and return the run command, revision, test output and blockers.
