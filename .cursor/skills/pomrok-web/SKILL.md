---
name: pomrok-web
description: Change or verify the Pomrok Next.js practice arena, catalog page, and /api/practice proxy. Use when editing app/, web combat playback, or browser training flows.
---

# Pomrok web arena

The browser is practice only. PvP stays in Telegram. Combat still runs on the Fastify API.

## Paths

- Page: `app/page.tsx` loads `/catalog` through `app/game-api.ts`
- Fight: `app/arena.tsx` posts to `/api/practice`
- Proxy: `app/api/practice/route.ts` forwards to the API, 4096-byte limit
- Health of the API is `/health` on port 3001; the site is port 3000

## Change rules

- Keep Ukrainian UI copy.
- Do not invent a second combat engine in the client. Play back `Fight.steps` from the API.
- If `world.toml` gains encounters or heroes, the catalog-driven UI should pick them up without hardcoded ids, except existing defaults.
- Probe user-agent `Pomrok-Uptime/1` must still be able to see `id="battleground"` when the catalog loads.

## Verify

1. Run `pomrok-quality`.
2. Start API and web, or Docker Compose.
3. In the browser: load the arena, switch dungeon/bot, pick a hero, start a fight, watch the log, confirm aftermath.
4. Check the unavailable state if the API is down.

A screenshot of the idle page is not enough.
