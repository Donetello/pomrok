---
name: pomrok-release
description: Work with Pomrok Docker, Compose, env files, Jenkins release constraints, and player-data volumes. Use when changing Dockerfile, compose files, .env.example, deployment docs, or release compatibility.
---

# Pomrok release

Local play uses Compose in this repo. Server release is Jenkins in a private deployment repository. Merging to `main` does not by itself document or change that private pipeline.

## Do not break

- Dockerfile targets `source`, `api`, `web`
- Volume `game-data` for `state.toml`
- Additive `state.toml` fields only
- `.env` stays untracked. Update `.env.example` when a new variable is required.

## Local stacks

```
docker compose up --build -d
docker compose -f compose.yaml -f compose.webhook.yaml up --build --wait --wait-timeout 90 api ngrok
docker compose -f compose.yaml -f compose.monitoring.yaml up --build -d
```

GitHub Actions **Telegram bot** only checks identity and that no webhook is set. It does not deploy.

## Checklist

1. `pomrok-quality`
2. Image build if Docker files changed
3. README still matches the real start commands
4. No secrets in git
