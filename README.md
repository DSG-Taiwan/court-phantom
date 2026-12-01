# Court Phantom

Court Phantom is a Halloween-themed volleyball simulator for coaches. Read a serve, preview a legal substitution as a ghost swap, and weigh the immediate matchup against the cost in the next rotation.

This is a Kiroween 2026 development candidate. The current build has a seeded TypeScript engine and a React tablet court. Offline recovery and tablet behavior still need independent verification. Matchup projections are fixture estimates. This project does not claim validation for live sideline use.

## Run locally

From the repository root with Node.js 24 and npm:

```sh
npm --prefix hud ci
npm run dev
```

Open the local address printed by Vite. To build the production bundle, run `npm run build`.

## Check the engine

```sh
npm --prefix engine/ts ci
npm run test:engine
python -B engine/fixture_test.py
```

The Python fixture is a reference for the browser implementation. See [Build notes](BUILD-NOTES.md) for the Kiro workflow, verification, and open items.

Released under the [MIT License](LICENSE).
