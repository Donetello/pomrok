---
name: pomrok-monitoring
description: Change or verify Pomrok OpenTelemetry metrics, Prometheus, Blackbox probes, Grafana dashboards, and alerts. Use when editing monitoring config, metrics exporters, /health readiness, or the Compose monitoring stack.
---

# Pomrok monitoring

Opt-in stack: `compose.monitoring.yaml` plus `config/monitoring/`. App metrics start only when `POMROK_METRICS_PORT` is set.

## Signals

- HTTP 5xx and p95 for web, API, and webhook
- Telegram updates, Bot API errors, outbox depth and oldest age
- State save failures
- Player new/active windows, fight and challenge counters
- Blackbox probes: API `/catalog`, bot `/health`, web arena body

## Rules

- Do not put tokens, message text, Telegram IDs, or usernames on metrics labels.
- Keep `/health` and uptime probes out of player HTTP traffic graphs.
- A successful `/health` does not prove Telegram delivery. Check outbox age too.
- Dashboard uid is `pomrok-uptime`. Grafana binds to localhost.
- Linear P0 also wants funnel metrics, correlation IDs, dashboard filters, and per-alert notes. Do not claim P0 done from the current stack alone.

## Verify

1. `pomrok-quality`, including `server/monitoring.test.ts`
2. Start the monitoring Compose stack with `GRAFANA_ADMIN_PASSWORD`
3. Confirm Prometheus targets and the Grafana dashboard queries
4. If alerts change, stop the API or block delivery and confirm the alert fires, then recovers
