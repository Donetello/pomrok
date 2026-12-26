# Spec: Hardest round after a defeat by a training bot
Spec ID: SPEC-01
Status: approved
Supersedes: none

## Problem and user
A player fights a training bot in Telegram. The fight plays out by itself, and the player gets one message with the result: who won, how many rounds, the final health. After a defeat that message does not say where the fight was lost. To find out, the player has to open the log ("Ходи бою") and compare health round by round, and the log does not even print health totals, only damage and bleeding.

Once the feature works, the result message after such a defeat has one more line, naming the round in which the hero lost the most health, for example `Раунд 4: 18 → 7 ОЗ`.

Terms used below:
- **Training-bot fight** - a Telegram fight against an entry of the `bot` catalogue in `config/world.toml` (today Олекса Ремінь, Дзвінка, Баба Жарина), started from "Битися з ботом". See D-1.
- **Hero** - the player's side, `left` in the `Fight` record.
- **Defeat** - `Fight.winner` is `right`.
- **Result message** - the Telegram message sent when a fight ends, with the "Ходи бою" button.
- **Hardest-round line** - the line this feature adds.

## Goals / Non-goals
**Goals**
- G-1. After a defeat by a training bot, the result message names the round with the hero's largest health loss, and that round is right.
- G-2. Nothing else the player, the web page or the operator sees changes.

**Non-goals**
- The line after victories, drawn fights, story fights (`dungeon`) or PvP - excluded by the request; drawn fights by D-2.
- The line in `/profile` or in the fight log - D-4; the request names only the place under the fight result.
- The line in web practice - the request is about Telegram.
- A caption such as "Найважчий раунд" before the line - the request gives the exact text without one (D-5); later, if players do not understand the line.
- Adding the line to fights finished before the release - their round data was never stored, only the formatted text.
- Changes to the combat rules or the full log - excluded by the request.

## User stories
- **US-1.** As a player who lost to a training bot, I want to see the round that cost me the most health, so that I know where the fight turned without reading the whole log.
- **US-2.** As a player in any other fight, or a reader of the log, the profile or the web page, I want everything to look as before, so that the new line appears only where it means something.

## Acceptance criteria (EARS)
"The Telegram game" is the module that turns a finished fight into messages (`server/telegram-game.ts` today). "The combat module" is the one that plays the fight (`server/combat.ts` today).

- **AC-1** (event-driven, US-1). WHEN a training-bot fight ends in the hero's defeat and the hero lost health in at least one round, the Telegram game shall include in the result message exactly one hardest-round line, for the round with the largest loss.
  Verify: test - a defeat with losses 9, 8, 0, 11, 7 in rounds 1-5 (the largest is not in the last round) -> the message has one such line and it names round 4.
- **AC-2** (ubiquitous, US-1). The Telegram game shall calculate the loss of round N from `Fight.steps` as the hero's health in the last entry of round N-1 minus the hero's health in the last entry of round N, where round 0 is the state before round 1.
  Verify: test - the hero has 35 in the round 0 entry, and the first entry of round 1 already shows 26 -> the loss of round 1 is 9, not 0.
- **AC-3** (event-driven, US-1). WHEN several rounds share the largest loss, the Telegram game shall show the one with the lowest round number.
  Verify: test - a defeat with equal largest losses in rounds 2 and 4 -> the line names round 2.
- **AC-4** (ubiquitous, US-1). The Telegram game shall never name round 0 in the hardest-round line.
  Verify: test - a defeat in a fight of one round -> the line names round 1 and starts from the health in the round 0 entry.
- **AC-5** (ubiquitous, US-1). The hardest-round line shall read `Раунд <N>: <health at the start of the round> → <health at its end> ОЗ`, with whole numbers and nothing before or after it on that line.
  Verify: test - the largest loss is in round 4, from 18 to 7 -> the line is exactly `Раунд 4: 18 → 7 ОЗ`.
- **AC-6** (ubiquitous, US-1). The result message after a defeat by a training bot shall show the elements, texts, order and states listed in `ui.md`, section 1.
  Verify: test - a defeat by a training bot -> the message matches section 1 line by line, buttons included.
- **AC-7** (unwanted behavior, US-1). IF the hero lost no health in any round, THEN the Telegram game shall send the result message without the hardest-round line.
  Verify: test - a fight record marked as a defeat in which the hero's health is the same in every entry -> the message equals today's text.
- **AC-8** (unwanted behavior, US-1). IF the round data is insufficient, THEN the Telegram game shall send the result message without the hardest-round line. Insufficient means any of: `Fight.steps` is empty; a round from 0 to `Fight.rounds` has no entry; the hero's health in an entry is not a whole number of 0 or more.
  Verify: test - three fight records: no entries, no round 0 entry, round 2 of 4 missing -> each message equals today's text and no error is raised.
- **AC-9** (event-driven, US-2). WHEN a training-bot fight ends in the hero's victory, the Telegram game shall send the result message without the hardest-round line.
  Verify: test - a victory in which the hero lost health -> the message equals today's text.
- **AC-10** (event-driven, US-2). WHEN a training-bot fight ends in a draw (`Fight.winner` is `draw`), the Telegram game shall send the result message without the hardest-round line.
  Verify: test - both fighters still stand after round 24 and the hero lost health -> the message equals today's text.
- **AC-11** (event-driven, US-2). WHEN a story (`dungeon`) fight ends with any outcome, the Telegram game shall send the result message without the hardest-round line.
  Verify: test - a defeat in a story fight -> the message equals today's text.
- **AC-12** (event-driven, US-2). WHEN a PvP fight ends with any outcome, the Telegram game shall send both players' result messages without the hardest-round line.
  Verify: test - an accepted challenge with a loser -> both messages equal today's text.
- **AC-13** (ubiquitous, US-2). The Telegram game shall keep the pages of the full log ("Ходи бою") the same as before this feature for the same `Fight` record.
  Verify: test - the log of a defeat by a training bot -> the same page texts and page breaks as before, no hardest-round line.
- **AC-14** (ubiquitous, US-2). The Telegram game shall keep the "Останній бій" text in `/profile` free of the hardest-round line.
  Verify: test - `/profile` straight after a defeat by a training bot -> the block shows only the fight summary, as today.
- **AC-15** (ubiquitous, US-2). The API shall keep the fields and the texts of the `POST /practice` response the same as before this feature.
  Verify: test - a web practice defeat by a bot -> no new field, and `summary` and `aftermath` have no hardest-round line.
- **AC-16** (ubiquitous, US-2). The combat module shall return the same `Fight` record as before this feature for the same fighters and the same sequence of draws.
  Verify: test - a fight with fixed draws -> the same winner, health, rounds, entries and summary as before the change.
- **AC-17** (ubiquitous, US-2). The monitoring shall keep its metric names, labels, dashboards and alerts the same as before this feature. See D-7.
  Verify: inspection - compare the monitoring code and `config/monitoring` before and after -> no differences.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request UKI-57; D-1, D-3, D-5, D-6 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-7 | NFR-3 | section 1 |
| G-2 | US-2 | request UKI-57; D-2, D-4; existing behaviour: `server/telegram-game.ts`, `server/api.ts` | AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17 | EC-8, EC-9 | - | section 2 (explains only) |
| G-1, G-2 | all | existing behaviour: `README.md`, `server/telegram-game.ts` | - | EC-10 | NFR-1, NFR-2 | - |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | The fight had one round | The line names round 1, from the starting health to 0 | AC-4 | yes |
| EC-2 | Several rounds share the largest loss | The first of them | AC-3 | yes |
| EC-3 | The largest loss is not in the last round | That earlier round is shown, not the one in which the hero fell | AC-1 | yes |
| EC-4 | The last blow is stronger than the health that was left | Only health really lost counts: with 7 left and damage 17, the loss is 7 | AC-2 | yes: the request compares health, not damage |
| EC-5 | In one round the hero loses health to both bleeding and a blow | Both count towards that round | AC-2 | no; follows from comparing health |
| EC-6 | The hero lost no health in any round | No line. The current rules cannot produce this in a defeat, because a defeat means health 0; it is a safeguard | AC-7 | yes |
| EC-7 | Round data is missing or damaged | No line, the rest of the message is sent. The current combat module always writes complete data; it is a safeguard | AC-8 | yes; what counts as insufficient is D-3 |
| EC-8 | A drawn fight after 24 rounds | No line | AC-10 | no; D-2 |
| EC-9 | The player opens the log or the profile after the defeat | No line there | AC-13, AC-14 | log yes; profile no, D-4 |
| EC-10 | The fight ended, or its message was queued, before the release | It stays as it was, without the line | NFR-1 | no |

## Non-functional requirements
- **NFR-1** (compatibility). The feature adds, renames and removes no field in `state.toml`, so the previous version can read a state saved by the new one, and the new one a state saved by the previous. Source: the release rule in `README.md`, "Випуск на сервер".
  Verify: test - save the state after a defeat by a training bot -> the same set of fields as before the feature; a state saved before the feature loads.
- **NFR-2** (cost). A defeat by a training bot puts exactly 1 result message in the delivery queue, as today. Source: existing behaviour, `server/telegram-game.ts`.
  Verify: test - one defeat by a training bot -> the queue grows by 1.
- **NFR-3** (automated checks, the owner's constraint). The project's automated tests cover at least these three situations: a fight of one round, a tie for the largest loss, and a largest loss that is not in the last round. Source: request UKI-57.
  Verify: inspection - read the tests -> each of the three situations is there and passes.

Considered, no requirement: performance - a fight has at most 24 rounds, all in memory; limits - no new input, and the line is at most a few dozen characters; reliability - queueing and redelivery do not change; security and privacy - the line holds only numbers about the player's own fight; accessibility - plain text drawn by the Telegram client, no colour or new control; logging - insufficient data cannot come from the current combat module, and leaving the line out harms nobody.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| Hero's health after each logged move, with its round | `Fight.steps[].hp[0]`, `Fight.steps[].round` | deterministic | exists: `shared/game.ts`, written in `server/combat.ts` |
| Outcome and number of rounds | `Fight.winner`, `Fight.rounds` | deterministic | exists: `shared/game.ts` |
| Kind of fight (story, bot, PvP) | the button the player pressed | deterministic; the `Fight` record itself does not carry it | exists: `server/telegram-game.ts` |
| Hardest-round line | the three rows above | deterministic | new; not stored as a field of its own |

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| Combat module -> Telegram game | the finished `Fight` | exists, unchanged | same process, no network; incomplete data - AC-8 |
| Telegram game -> delivery queue -> Telegram | the text of the result message | exists; the text may be one line longer | unchanged: the queued message is retried as today |

### Contracts
No API, event or stored record changes. The only new observable shape is the text line of AC-5.

Worked example, hero with 35 health:

| Round | Hero's health in its last entry | Loss |
|---|---|---|
| 0 (initial state) | 35 | not a round |
| 1 | 26 | 9 |
| 2 | 18 | 8 |
| 3 | 18 | 0 |
| 4 | 7 | **11** |
| 5 | 0 | 7 |

Line: `Раунд 4: 18 → 7 ОЗ`.

### Sources of this spec
- The owner's request: tracker item UKI-57, received 2026-12-26. It is also the only design source: a text description, no mockups.
- Code and documents: `server/combat.ts` (each entry stores health after the move; round 0 is the opening entry; health never goes below 0), `server/telegram-game.ts` (result message, log pages, profile), `shared/game.ts`, `shared/uk.ts`, `server/api.ts`, `server/store.ts`, `server/telegram.ts`, `server/monitoring.ts`, `config/world.toml`, `README.md`.
- Research outside the repository: not needed.
- **Decisions accepted in advance.** On 2026-12-26 the owner wrote: "For everything else I accept your recommendations as my answers." The decisions below are the author's recommendations taken under that sentence. The owner read D-1 to D-6 as a list and approved the spec with them on 2026-12-26.
  - **D-1.** What is a "training bot"? -> Every opponent of the `bot` catalogue, in Telegram only. Reason: the product has no "training bot" by that name; these are the opponents behind "Битися з ботом", and the request sets them apart from story fights and PvP. Affects AC-1.
  - **D-2.** Is the line shown after a drawn fight with a bot? -> No. Reason: the request says "після поразки", and a draw is counted separately from a defeat. "Нічия за втратою ОЗ" in the request is read as a tie between rounds, not a drawn fight. Affects AC-10.
  - **D-3.** What is "insufficient data"? -> The three conditions of AC-8; one gap removes the line altogether. Reason: with a gap the largest loss cannot be known, and a wrong round is worse than none. Affects AC-8.
  - **D-4.** Does the line also appear in `/profile`, which repeats the fight summary? -> No. Reason: the request names only the place under the fight result. Affects AC-14.
  - **D-5.** Does the line get a caption? -> No, the text is exactly as in the example. Reason: the example is the owner's own wording. Affects AC-5.
  - **D-6.** Where exactly is "під результатом бою", given that the message has a summary and then the encounter's closing text? -> On the next line after the summary, before the closing text. Reason: the numbers stay together and the story text still ends the message. Affects AC-6 and `ui.md`, section 1.
  - **D-7.** What does "Моніторинг залишається першим етапом" require of this feature? -> Nothing new: monitoring is a separate stage that is already in the product (commit `76aa54a`, #12), and this feature neither changes nor extends it. The owner approved this on 2026-12-26. Affects AC-17.

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| None new | The line is built only from numbers the game calculated itself. The player's name is already in the summary, and the message is sent as plain text without markup | No change |

## Open questions
None.
