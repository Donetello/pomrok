# Hardest Round Implementation Plan

**Goal:** After a defeat by a training bot, the Telegram result message names the round in which the hero lost the most health; nothing else changes.
**Spec:** `specs/2026-12-26-hardest-round/spec.md` (SPEC-01, approved), with `ui.md` next to it
**Execution mode:** single-agent (the planner's recommendation, accepted under the owner's advance delegation, 2026-12-26)
**Architecture:** A new pure module, `server/hardest-round.ts`, finds the round from `Fight.steps`. `server/telegram-game.ts` gets an exported pure function that builds the result text from a `Fight` and its kind, and `finish` sends that text. The combat module, API, store and monitoring are not edited.
**Assumptions:**
- An entry whose round number is above `Fight.rounds` is not treated as a round; the combat module never writes one.
- The repository has no `CLAUDE.md`, `AGENTS.md` or `INSIGHTS.md`; conventions below are inferred from `README.md`, the manifests and neighbouring code.

## Requirements
| ID | Requirement | Tasks |
|---|---|---|
| AC-1 | see spec | 2, 3 |
| AC-2, AC-3, AC-4 | see spec | 2 |
| AC-5, AC-6 | see spec | 3 |
| AC-7, AC-8 | see spec | 2, 3 |
| AC-9, AC-10, AC-11, AC-12 | see spec | 3 |
| AC-13, AC-14, AC-15, AC-16 | see spec | 1 |
| AC-17 | see spec (inspection) | Verification; no task edits monitoring |
| NFR-1 | see spec | 1 |
| NFR-2 | see spec | 3 |
| NFR-3 | see spec | 2 (inspection in Verification) |

## Decisions
The owner did not review these items individually. Before the first planning round they delegated the execution mode and technical choices to the planner's recommendations; anything visible to the player or contradicting the spec had to come back to them. Nothing of that kind was found.
- Execution mode -> single-agent, accepted under the advance delegation, 2026-12-26.
- Where the logic lives and how tests supply an exact fight -> a new pure module `server/hardest-round.ts` plus an exported pure result-text function in `server/telegram-game.ts`; no `vi.mock` and no test-only parameter. Accepted under the advance delegation, 2026-12-26.
- Planner's assumptions 1-7 of the first round -> accepted under the advance delegation, 2026-12-26: the fight kind comes from the caller; the line is only in the sent text; `roundLabel` is reused; rounds above `Fight.rounds` are ignored; fixed-draw values come from the current `combat.ts`; tests follow the existing style; `npm ci` runs once first.

## Project checks
| Package | Typecheck | Lint | Test files | Full tests | Written in |
|---|---|---|---|---|---|
| repository root | `npm run check` | `npm run lint` | `npm test -- <files>` | `npm test` (CI: `npm run test:coverage`) | `package.json` scripts; `README.md`, "Розробка"; `.github/workflows/quality.yml` |

`node_modules` is missing. Before Task 1 run `npm ci` once in the root (`README.md`, "Розробка"; needs Node 24 and network). `package-lock.json` must stay unchanged.

## Rules the implementer will apply
| Source | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| Existing code, `Dockerfile` (`node server/main.ts`) | `server/*.ts` | Node runs these files directly: local imports carry the `.ts` extension, type-only imports use `import type`, and there are no enums or constructor parameter properties. | no |
| Existing code | `server/hardest-round.ts` | The module is pure: it takes a `Fight` and returns a value, with no state, I/O or player-facing text. | no |
| Existing tests | `server/hardest-round.test.ts` | Use `test` from `vitest` and `node:assert/strict`; clean up with `onTestFinished`, as in `server/game.test.ts`. | no |
| `engineering-paved-path:unit-testing` | `server/hardest-round.test.ts` | Do not mock project modules, use no snapshots, and pass a literal `now` to `handleGameInput`. | no |
| `engineering-paved-path:unit-testing` | `server/hardest-round.test.ts` | A test that plays a real random fight asserts only what holds for every sequence of draws. | no |

## Global Constraints
- Do not edit `server/combat.ts`, `server/api.ts`, `server/store.ts`, `server/game-totals.ts`, `shared/`, `config/`, any monitoring file, `package.json` or `package-lock.json`.
- Do not edit `spec.md` or `ui.md`. If the work seems to need a change in what the player sees, stop and report it.
- Never add the line to `Fight.summary` or `lastFight`: `/profile` prints the stored summary (`server/telegram-game.ts`, `case "profile"`).
- `State`, `Player`, `Delivery` and `lastFight` get no new field; the previous release must be able to read `state.toml` (`README.md`, "Випуск на сервер").
- No commits, pushes or pull requests - the owner does those.

## Execution
| Wave | Lane | Tasks (at most 5) | Files only this lane changes | Starts when |
|---|---|---|---|---|
| 1 | A | 1, 2, 3 | `server/hardest-round.ts`, `server/hardest-round.test.ts`, `server/telegram-game.ts` | `npm ci` has finished |

## Tasks

### Task 1: Pin today's behaviour
**Package:** root · **Covers:** AC-13, AC-14, AC-15, AC-16, NFR-1
**Files:**
- Create: `server/hardest-round.test.ts`
- Modify: `server/telegram-game.ts` (only add `export` to `fightPages`)
**Consumes:** `fight(left, right, box)` and `MarbleBox` from `server/combat.ts`; `createApi(world)` from `server/api.ts`; `TomlStore` from `server/store.ts`; `loadWorld("config/world.toml")` from `server/world.ts`.
**Produces:** exported `fightPages(result: Fight): string[]`; in the test file, a helper returning a test world for a certain outcome. Later tasks reuse both.

These tests describe existing behaviour, so they pass at once and must still pass after Task 3.

- [x] Add the test-world helper. It works on `structuredClone(world)` and changes the first hero (new players get it) and the opponent of the encounter used:
  - *defeat*: hero unchanged; opponent `hp 100000, attack 1000, armor 1000, speed 9`. The first hit takes all the hero's health, so the only loss is in the last round.
  - *draw*: hero `hp 100000`; opponent `hp 100000, attack 1, armor 1000, speed 9`.
  - *victory with health lost*: hero `hp 100000`; opponent `hp 60, attack 1, armor 0, speed 9`.
- [x] AC-13: call `fightPages` with a hand-made bot defeat of one round whose entries have 1000-character texts `a` (round 0), `b` and `c` (both round 1), without `roll`. Expect exactly two pages: `Перший хід\n<a>\n\nРаунд 1\n<b>` and `Раунд 1\n<c>`. Then, after a bot fight in the *defeat* world, press "Ходи бою": the message is `Літопис бою · 1/<pages>\n\n<lastFight.pages[0]>`, and no stored page contains `→`.
- [x] AC-14: send `/profile` right after a bot defeat; the whole text equals today's format, ending in `Останній бій\n<lastFight.summary>`, and has no `→`.
- [x] AC-15: `POST /practice` with `mode: "bot"` in the *defeat* world; the response keys are exactly `aftermath, hp, left, right, rounds, steps, summary, winner`, `aftermath` is the encounter's `defeat`, and `summary` equals the format in `server/combat.ts:84` with no line break.
- [x] AC-16: play `fight` with fixed draws, replacing `box.draw` as `server/game.test.ts` does. Choose fighters and draws that give a defeat of several rounds with a wound. Run it on the unmodified `combat.ts` and write the resulting winner, health, rounds, all entries and summary into the test as literals.
- [x] NFR-1: after a bot defeat, save and reload with `TomlStore` in a temporary folder. The reloaded state equals the saved one, with exactly these keys: player `createdAt, draws, heroId, id, lastActiveAt, lastFight, losses, name, username, wins`; `lastFight` `id, language, pages, summary`; queued message `chatId, keyboard, queuedAt, text`. Also write a literal old-style `state.toml` (one player with `lastFight`, no `createdAt`, `lastActiveAt` or `gameTotals`): it loads and `/profile` answers.
- [x] Run `npm test -- server/hardest-round.test.ts` in the root -> all tests pass with `fightPages` changed only by `export`.

### Task 2: Find the hardest round
**Package:** root · **Covers:** AC-1, AC-2, AC-3, AC-4, AC-7, AC-8, NFR-3
**Files:**
- Create: `server/hardest-round.ts`
- Test: `server/hardest-round.test.ts`
**Consumes:** types `Fight` and `Step` from `shared/game.ts`; the hero's health is `step.hp[0]`.
**Produces:** `hardestRound(fight: Pick<Fight, "rounds" | "steps">): { round: number; start: number; end: number } | undefined`

- [x] Write failing tests with hand-made records. A small helper that builds a `Fight` from the hero's health per entry keeps them short; Task 3 reuses it.
  - Health 35, 26, 18, 18, 7, 0 in rounds 0-5 -> round 4, 18 to 7 (the largest loss is not in the last round).
  - Round 0 has 35 and the first entry of round 1 already shows 26 -> the loss of round 1 is 9.
  - Several entries in one round (bleeding, then a blow) -> both count, and the last entry is the end of the round.
  - Equal largest losses in rounds 2 and 4 -> round 2.
  - A fight of one round -> round 1, from the round 0 health to 0.
  - The same health in every entry -> `undefined`.
  - No entries; no round 0 entry; round 2 of 4 missing; health of `-1`, `1.5` or `NaN` in any entry, even one that is not the last of its round -> `undefined`, nothing thrown.
- [x] Implement it: check the hero's health in every entry with `Number.isInteger` and `>= 0`; keep the last health per round; require every round from 0 to `rounds`; compare round N with N-1 and replace the best only on a strictly larger loss, starting from 0.
- [x] Run `npm test -- server/hardest-round.test.ts` in the root -> all tests pass.

### Task 3: Put the line into the result message
**Package:** root · **Covers:** AC-1, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, NFR-2
**Files:**
- Modify: `server/telegram-game.ts` (new exported function; `finish` and its two calls)
- Test: `server/hardest-round.test.ts`
**Consumes:** `hardestRound(fight)` returning `{ round, start, end } | undefined` from `server/hardest-round.ts`; `roundLabel(round)` from `shared/uk.ts`, which gives `Раунд <N>`; `ui.md`, section 1 (binding layout); the test worlds and the `Fight` helper already in the test file.
**Produces:** `resultMessage(result: Fight, kind: Mode | "pvp"): string`

- [x] Write failing tests of `resultMessage` with hand-made records:
  - Kind `bot`, defeat, losses 9, 8, 0, 11, 7 -> the whole text is `<summary>\nРаунд 4: 18 → 7 ОЗ\n\n<aftermath>`.
  - Kind `bot`, defeat with no loss, and each insufficient-data record of AC-8 -> `<summary>\n\n<aftermath>`.
  - Kind `bot`, victory and draw in which the hero lost health -> `<summary>\n\n<aftermath>`.
  - Kind `dungeon`, the same defeat -> `<summary>\n\n<aftermath>`; kind `pvp`, the same defeat without `aftermath` -> `<summary>`.
- [x] Write tests through `handleGameInput`:
  - *Defeat* world, callback `bot:<id>` -> the queue grows by exactly 1. The text is the stored summary, then `Раунд <R>: <hero hp> → 0 ОЗ` with `R` from the summary, a blank line and the encounter's `defeat`. The keyboard is "Ходи бою" followed by today's three menu rows, compared in full.
  - *Victory* and *draw* worlds with a bot, and the *defeat* world with callback `dungeon:<id>` -> `<summary>\n\n<closing text>`. The draw's closing text is in `fightEncounter`, `server/combat.ts:90`.
  - PvP: `/start` for two players, `/challenge @name`, accept, in a world where every hero has `attack 1000` -> both messages equal the stored summary.
- [x] Add `resultMessage`: the line exists only when `kind` is `bot`, `winner` is `right` and `hardestRound` returns a value. It follows the summary after one line break; `aftermath`, when present, follows after one blank line.
- [x] Give `finish` the kind as a parameter: the accepted challenge passes `"pvp"`, the encounter branch passes `action`. Replace the inline `text` with `resultMessage(result, kind)` and leave `report` as it is.
- [x] Run `npm test -- server/hardest-round.test.ts server/game.test.ts` in the root -> all tests pass, those of Task 1 included and unedited.
- [x] Run `npm run check` and `npm run lint` in the root -> no errors or warnings.

## Verification
| Command or look | Run in | Needs | Expected |
|---|---|---|---|
| `npm run lint` | root | - | no errors or warnings |
| `npm run check` | root | - | no errors |
| `npm run test:coverage` | root | - | every test file passes |
| `npm run build` | root | - | the build succeeds |
| AC-17, inspection: `git diff --stat 67ce5e0 -- config server/monitoring.ts shared instrumentation.ts compose.monitoring.yaml` | root | - | empty output |
| `git diff --stat 67ce5e0 -- server/combat.ts server/api.ts server/store.ts server/game-totals.ts package.json package-lock.json` | root | - | empty output |
| NFR-3, inspection: read `server/hardest-round.test.ts` | root | - | a one-round fight, a tie, and a largest loss outside the last round are each tested |

## Out of scope
- The non-goals of the spec: the line in other fights, `/profile`, the log or web practice; a caption; fights finished before the release; combat rule changes.
- New metrics or logging for missing round data.

## Risks
- The line leaks into the profile or the log through `summary`. Limited by building it only in `resultMessage` and by the AC-13 and AC-14 tests.
- Tests that play random fights become flaky. Limited by the test worlds, whose outcome does not depend on the draws; exact numbers are tested on hand-made records.

## For reviewers
- **Architecture:** `resultMessage` and `fightPages` are exported from `server/telegram-game.ts` so that tests can pass exact `Fight` records; the fight kind is passed by the caller because `Fight` does not carry it.
- **Security:** no new input, outbound call or stored field. The spec lists no new untrusted input; the line holds only numbers the game calculated, sent as plain text as today.
