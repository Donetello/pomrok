---
name: pomrok-telegram
description: Change or review the Pomrok Telegram bot, commands, callbacks, challenges, outbox, polling, webhook, and ngrok. Use when editing server/telegram.ts, telegram-game.ts, telegram-webhook.ts, or bot menus.
---

# Pomrok Telegram

Game input goes through `handleGameInput` in `server/telegram-game.ts`. Delivery uses the `state.outbox` queue.

## Runtime modes

- Polling: `POMROK_BOT_KEY` or legacy `TELEGRAM_BOT_TOKEN`. Fail if a webhook is already set.
- Webhook: `TELEGRAM_WEBHOOK_SECRET` plus `TELEGRAM_WEBHOOK_URL` or ngrok (`compose.webhook.yaml`).
- No token: browser practice still works.

Local webhook:

```
docker compose -f compose.yaml -f compose.webhook.yaml up --build --wait --wait-timeout 90 api ngrok
```

## Rules

- Private chats only. Duplicate `update_id` values are ignored.
- Challenges last 24 hours. Only the recipient can accept or decline, once.
- Both players must have opened the bot. `/challenge @username` needs a known username.
- Keep command descriptions and replies Ukrainian.
- Never print tokens or webhook secrets.
- Persist through `TomlStore`. Follow the `state.toml` compatibility rule.

## Tests

Cover the changed path in `server/game.test.ts` or `server/telegram-webhook.test.ts`: restart, duplicate delivery, and challenge resolve-once when those flows move.

Then run `pomrok-quality`.
