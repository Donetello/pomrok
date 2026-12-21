---
name: pomrok-combat
description: Change or review Pomrok D6 marble-box combat, wound effects, heroes, and encounter stats. Use when editing server/combat.ts, shared/uk.ts combat rules, hero or opponent stats, or fight tests.
---

# Pomrok combat

Source of truth: `server/combat.ts`, `shared/uk.ts`, `config/world.toml`.

## Rules

- Faster fighter acts first. Equal speed is decided internally at random.
- Each round ends on its own after a short window. A chosen trick does not end the round early.
- Each fighter may use three different tricks in a fight, and only one trick in a round.
- Tricks trade one advantage for another: aim, brace, brew. Gambit is strong and often backfires, including a lost fight.
- Flee works only in a dungeon fight against a monster whose power greatly exceeds the hero.
- If the window expires with no trick, the strike happens with no trick.
- Internal D6 faces still drive hits. Player-facing copy must not mention marbles or the box.
- 1 is a miss. 6 is a critical hit.
- Damage is `max(1, attack + trickBonus + roll - 3 - armor - armorBonus - penalty + crit)`.
- First time HP drops to half or below: 1 bleed for 2 turns, 2 weaken next 2 attacks, otherwise no extra effect.
- After 12 rounds with both alive, the fight is a draw.
- Telegram and web practice play rounds one at a time. Auto `fight()` still resolves with no tricks for tests.

## Changing combat

1. Keep Telegram and web practice on the same `fight` / `fightEncounter` path.
2. Pin marble faces in tests. Do not rely on live RNG.
3. Update `shared/uk.ts` if the player-facing rules change.
4. Re-check dungeon and bot encounters in `world.toml` if stats move.
5. Run `pomrok-quality`.

## Scope guards

- UKI-53 (in-fight rest) must not change PvP.
- UKI-55 (speed/armor preview) must not change combat rules, arena bots, or PvP.
- Do not add gold, streaks, or campfire healing to combat unless the Linear ticket asks for it and the change is wired into play.
