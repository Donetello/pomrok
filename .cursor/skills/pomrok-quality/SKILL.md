---
name: pomrok-quality
description: Run Pomrok lint, typecheck, Vitest, coverage, and Next.js build. Use when changing code, checking CI, verifying a fix, or finishing a task in this repository.
---

# Pomrok quality

## Run

From the repo root, Node.js 24:

```
npm ci
npm run harness
npm run lint
npm run check
npm test
npm run build
```

Use `npm run test:coverage` when coverage or Sonar is in scope. Tests live only in `server/**/*.test.ts`.

## Pass criteria

- `npm run harness` exits 0
- ESLint exits 0 with `--max-warnings=0`
- `tsc --noEmit` is clean
- Vitest is green, including combat, Telegram, webhook, monitoring, and campfire tests
- Next.js build succeeds

## If something fails

1. Read the first real error, not the last summary line.
2. Fix the cause in source. Do not weaken lint, types, or tests to get green.
3. Re-run the failed command, then the full set above.

## Do not

- Skip `npm ci` on a clean tree
- Put tests outside `server/**/*.test.ts` without updating `vitest.config.ts` and `sonar-project.properties`
- Treat a green unit test as proof that Telegram or the web arena is wired
