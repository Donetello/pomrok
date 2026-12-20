---
name: pomrok-world
description: Edit Pomrok story, heroes, dungeon encounters, and bot opponents in config/world.toml. Use when changing world content, victory or defeat text, Ukrainian folklore copy, or loadWorld validation.
---

# Pomrok world

Content lives in `config/world.toml`. `server/world.ts` loads and validates it.

## Validation

- Story needs title, hook, and a non-empty prologue.
- Hero and encounter ids match `/^[a-z0-9-]{1,24}$/` and are unique.
- Fighters need name, hp > 0, attack > 0, armor >= 0, speed >= 0.
- Encounters need difficulty, victory, defeat, and a valid opponent.

## Editing

1. Keep the Carpathian tone: dry humor, village bureaucracy, no grimdark dump.
2. Player-facing text stays Ukrainian.
3. After edits, run `npm test` so `loadWorld("config/world.toml")` still passes.
4. If a new encounter is added, confirm Telegram dungeon/bot menus and the web arena catalog both show it.

## Ticket guards

- UKI-54 changes only the keep victory text. Keep the dawn returning to the village. Do not add items, currency, combat changes, or save changes. Leave the defeat text alone.
- A new chapter belongs after monitoring. Prototype in `world.toml` first.
