---
name: pomrok-combat
description: Change or review Pomrok D6 marble-box combat, wound effects, heroes, and encounter stats. Use when editing server/combat.ts, shared/uk.ts combat rules, hero or opponent stats, or fight tests.
---

# Pomrok combat

Source of truth: `server/combat.ts`, `shared/uk.ts`, `config/world.toml`.

## Rules

- Faster fighter acts first. Equal speed draws a marble.
- The box holds faces 1–6. A face returns only after the box is empty.
- 1 is a miss. 6 is a critical hit.
- Damage is `max(1, attack + roll - 3 - armor - penalty + crit)`.
- First time HP drops to half or below, draw a wound marble: 1 bleed for 2 turns, 2 weaken next 2 attacks, otherwise no extra effect.
- After 24 rounds with both alive, the fight is a draw.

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
