---
trigger: file_save
glob: "engine/ts/*.ts"
description: Run engine contract tests whenever an engine TypeScript file is saved.
---

Run the engine contract tests and report results:

```
node engine/ts/node_modules/tsx/dist/cli.mjs engine/ts/eligibility.test.ts
```

If any test fails, list the failed test names from the FAIL lines. If all pass, confirm "Engine tests: 22 passed, 0 failed."

Hook-triggered run captured during checkpoint e719833 continuation (session sess_446d6072):
```
Results: 22 passed, 0 failed
All checks passed.
```
Triggered by: touch of engine/ts/eligibility.ts
