# Pomrok agent harness

Pomrok is a Ukrainian Carpathian Telegram game (TypeScript, Fastify) plus a Next.js practice arena. Both share combat, `config/world.toml`, and Ukrainian fight logs.

Read this file first. Then load the matching skill under `.cursor/skills/`.

## Commands

Node.js 24. Install with `npm ci`.

| Command | Purpose |
| --- | --- |
| `npm run harness` | Agent harness files, skills, and rules |
| `npm run lint` | ESLint, max warnings 0 |
| `npm run check` | TypeScript |
| `npm test` | Vitest (`server/**/*.test.ts`) |
| `npm run test:coverage` | Coverage + `coverage/lcov.info` |
| `npm run build` | Next.js |
| `npm run dev:api` | API on port 3001 |
| `npm run dev` | Web arena on port 3000 |

Before finishing a code change, run harness, lint, check, test, and build. Follow `pomrok-quality`.

## Layout

- `server/combat.ts` — D6 marble-box fights
- `server/telegram-game.ts` — commands, callbacks, challenges
- `server/store.ts` — `state.toml`
- `server/world.ts` + `config/world.toml` — story, heroes, encounters
- `app/` — browser practice arena
- `shared/` — types, Ukrainian rules, metrics helpers
- `compose.yaml`, `compose.webhook.yaml`, `compose.monitoring.yaml`

## Invariants

- Player-facing text, README, bot buttons, and combat logs stay Ukrainian.
- `state.toml` may gain fields. Do not rename or remove fields without a manual release.
- Jenkins uses Dockerfile targets `source`, `api`, and `web`. Do not rename them.
- Keep the private Jenkins pipeline out of this repository.
- Do not log bot tokens, webhook secrets, message text, Telegram IDs, or usernames in metrics.
- Preserve the Docker volume `game-data`.
- Linear project **Pomrok** (`P-UKI-5`): monitoring first, then backlog tickets UKI-53/54/55, then a new chapter, then online beta.

## Skills

| Skill | When |
| --- | --- |
| `pomrok-quality` | Any code change, failing CI, or local verification |
| `pomrok-combat` | Combat rules, heroes, encounter stats, fight tests |
| `pomrok-world` | `world.toml`, story, victory/defeat copy |
| `pomrok-telegram` | Bot commands, callbacks, webhook, polling, outbox |
| `pomrok-web` | Arena UI, `/api/practice`, browser checks |
| `pomrok-review` | Pull requests, Linear scope, merge readiness |
| `pomrok-release` | Docker, Compose, Jenkins, env, volumes |
| `pomrok-monitoring` | Metrics, Grafana, Prometheus, alerts |

Review PRs with `pomrok-review` and the `pomrok-reviewer` agent.

## Current caveats

- `server/campfire.ts` can spend gold, but player `state.toml` has no gold field and nothing calls the campfire from Telegram or the web arena.
- Do not treat isolated helpers as shipped gameplay until they are wired, tested, and documented against current `main`.
