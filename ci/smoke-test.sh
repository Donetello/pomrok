#!/usr/bin/env bash
# Starts the built images together, without Telegram, and plays one fight: ci/smoke-test.sh <api image> <web image>
set -euo pipefail
id="pomrok-smoke-$$"
clean_up() {
  local code=$?
  if [ "$code" != 0 ]; then
    for service in api web; do echo "--- $service log"; docker logs --tail 50 "$id-$service" 2>&1 || true; done
  fi
  docker rm --force --volumes "$id-api" "$id-web" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
}
trap clean_up EXIT

docker network create "$id" >/dev/null
# The empty token keeps this copy away from Telegram.
docker run --detach --name "$id-api" --network "$id" --network-alias api --env POMROK_BOT_KEY= "$1" >/dev/null
docker run --detach --name "$id-web" --network "$id" --env GAME_API_URL=http://api:3001 "$2" >/dev/null

docker exec --interactive "$id-web" node --input-type=module - <<'JS'
const until = Date.now() + 60_000;
async function get(url, options) {
  for (;;) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
      if (response.ok) return response;
      if (Date.now() > until) throw new Error(`${url} answered ${response.status}`);
    } catch (error) {
      if (Date.now() > until) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
await get("http://api:3001/health");
const { heroes, bot } = await (await get("http://api:3001/catalog")).json();
const page = await (await get("http://127.0.0.1:3000/")).text();
if (!page.includes('id="battleground"')) throw new Error("the web page opens without the game");
const fight = await get("http://127.0.0.1:3000/api/practice", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ heroId: heroes[0].id, mode: "bot", encounterId: bot[0].id }),
});
if (!Object.keys(await fight.json()).length) throw new Error("the fight has no result");
console.log("Smoke test passed: health, web page and one fight.");
JS
