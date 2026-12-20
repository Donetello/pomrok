---
name: pomrok-review
description: Review Pomrok pull requests and diffs against Linear scope, current main, combat rules, state.toml compatibility, and whether gameplay is actually wired. Use when reviewing PRs, checking merge readiness, or applying the Pomrok harness to a change.
---

# Pomrok review

Use this skill for every Pomrok PR. Prefer the `pomrok-reviewer` agent for a read-only pass.

## Steps

1. Read the PR title, body, files, and CI on the **current head**. Note if checks ran on an old base.
2. Compare with current `origin/main`. Record behind/ahead counts and merge conflicts.
3. Check Linear project Pomrok. Monitoring is P0. UKI-53/54/55 say monitoring stays first. Do not expand a ticket past its acceptance criteria.
4. Read the diff. Confirm the feature is called from Telegram and/or the web arena if the PR claims player-facing behavior.
5. Check Ukrainian copy, `state.toml` compatibility, secrets, and Dockerfile target names.
6. Run or inspect `pomrok-quality` on the PR head when a local checkout is available.

## Block merge when

- The branch conflicts with current `main`
- CI is stale or failing
- README or `.env.example` describes behavior the game does not run
- A helper is unwired (`rewardFor`, `restAtCampfire`, and similar) but the PR presents it as shipped
- Tests cover only the helper, not the player path
- The change adds currency, items, or combat rules outside the ticket
- `state.toml` fields are renamed or removed
- Version bumps without a real release

## Output

```
Verdict: merge | fix then merge | do not merge
Base: current main SHA, conflicts yes/no
Linear: matching issue or none
Wired: Telegram / web / neither
Findings:
- severity: detail, file
```

Severity: critical, should-fix, note.
