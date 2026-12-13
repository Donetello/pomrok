#!/usr/bin/env bash
# Tests pomrok-deploy against a real Docker Engine inside a throwaway container.
# Needs Docker and the right to run a privileged container. Run: bash deploy/test.sh
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite the paths inside the container

if [ "${1:-}" != inside ]; then
  name="pomrok-deploy-test-$$"
  trap 'docker rm --force --volumes "$name" >/dev/null 2>&1 || true' EXIT
  docker run --detach --privileged --name "$name" docker:29-dind >/dev/null
  # Sent as an archive: a bind mount would hand Windows paths to the engine.
  tar -cf - compose.yaml pomrok-deploy test test.sh | docker exec -i "$name" sh -c 'mkdir /src && tar -xf - -C /src'
  docker exec "$name" sh -c 'apk add --no-cache bash coreutils curl diffutils grep util-linux >/dev/null
    until docker info >/dev/null 2>&1; do sleep 1; done'
  docker exec "$name" bash /src/test.sh inside
  exit
fi

ROOT=/srv/pomrok
DATA=/var/lib/docker/volumes/pomrok_game-data/_data
failures=0

docker run --detach --name registry --publish 127.0.0.1:5000:5000 registry:2 >/dev/null 2>&1
install -m 0755 pomrok-deploy /usr/local/sbin/pomrok-deploy
install -d -m 0700 "$ROOT"
install -m 0644 compose.yaml "$ROOT/compose.yaml"
printf 'REGISTRY=localhost:5000\nTELEGRAM_URL=http://localhost:5000/v2/\n' > "$ROOT/deploy.conf"
printf 'POMROK_BOT_KEY=123:test\n' > "$ROOT/.env"
sum="$(sha256sum compose.yaml | cut -d ' ' -f 1)"

# image <role> <behaviour> <version>: builds, pushes and prints the digest, then forgets the local copy
image() {
  local tag="localhost:5000/pomrok/$1:$3"
  docker build --quiet --build-arg "ROLE=$1" --build-arg "BEHAVIOUR=$2" --build-arg "VERSION=$3" --tag "$tag" test >/dev/null
  docker push --quiet "$tag" >/dev/null
  docker image inspect --format '{{index .RepoDigests 0}}' "$tag" | cut -d @ -f 2
  docker image rm "$tag" >/dev/null
}
running() { docker inspect --format '{{.Config.Image}} {{.State.Status}}' pomrok-api-1 pomrok-web-1 2>/dev/null | sed 's/.*@//' | paste -sd ' ' - || true; }
up() { echo "$1 running $2 running"; }
check() { if [ "$2" = "$3" ]; then echo "  ok: $1"; else echo "  FAILED: $1: expected '$3', got '$2'"; failures=$((failures + 1)); fi; }
# deploy <expected exit code> <command> <line for stdin>
deploy() {
  local want="$1" code=0
  shift
  sleep 1 # release folders are named by the second
  printf '%s\n' "$2" | pomrok-deploy "$1" > /tmp/output 2>&1 || code=$?
  check "exit code" "$code" "$want"
  [ "$code" = "$want" ] || sed 's/^/    /' /tmp/output
}
title() { echo; echo "$1"; }

A1="$(image api good 1)"; W1="$(image web good 1)"
A2="$(image api good 2)"; W2="$(image web good 2)"
A3="$(image api good 3)"; W3="$(image web good 3)"
NEVER="$(image api never-healthy 1)"; CRASH="$(image api crash 1)"; DIES="$(image api dies-later 1)"
WRITES="$(image api writes-then-fails 1)"; NO_GAME="$(image web no-game 1)"; PICKY="$(image api needs-file 1)"; TURNS_BAD="$(image api turns-bad 1)"
MISSING="sha256:$(printf '0%.0s' {1..64})"

title "Refuses the first release when something is missing"
deploy 10 first "$A1 $W1 $sum"                                      # no volume
docker volume create pomrok_game-data >/dev/null
deploy 10 first "$A1 $W1 $sum"                                      # no state.toml
check "the reason is player data" "$(grep -c 'state.toml' /tmp/output)" 1
printf 'lastUpdateId = 7\nplayers = []\n' > "$DATA/state.toml"
chown -R 1000:1000 "$DATA"
deploy 10 release "$A1 $W1 $sum"                                    # nothing to return to
printf 'POMROK_BOT_KEY=\n' > "$ROOT/.env"
deploy 10 first "$A1 $W1 $sum"                                      # no token
printf 'POMROK_BOT_KEY=123:test\n' > "$ROOT/.env"
check "nothing was started" "$(running)" ""

title "A first release that does not work leaves nothing running"
deploy 30 first "$CRASH $W1 $sum"
check "no release is current" "$(readlink "$ROOT/current" || true)" ""
check "the bot is stopped" "$(docker inspect --format '{{.State.Status}}' pomrok-api-1 2>/dev/null || echo none)" exited

title "First release"
deploy 0 first "$A1 $W1 $sum"
check "version 1 runs" "$(running)" "$(up "$A1" "$W1")"
deploy 10 first "$A1 $W1 $sum"

title "Refuses bad input"
for line in "" "$A2" "$A2 $W2" "$A2 $W2 $sum extra" "latest $W2 $sum" "$A2 $W2 \$(id)" "$A2;id $W2 $sum"; do
  deploy 10 release "$line"
done
deploy 10 release "$A2 $W2 ${sum/[0-9a-f]/x}"
deploy 10 release "$A2 $W2 $(printf '0%.0s' {1..64})"
check "the reason is the Compose file" "$(grep -c 'compose.yaml' /tmp/output)" 1
deploy 10 release "$MISSING $W2 $sum"
code=0; pomrok-deploy delete >/dev/null 2>&1 </dev/null || code=$?; check "unknown command" "$code" 10
check "version 1 still runs" "$(running)" "$(up "$A1" "$W1")"

title "Refuses while Telegram is unreachable"
cp "$ROOT/deploy.conf" /tmp/deploy.conf
printf 'REGISTRY=localhost:5000\nTELEGRAM_URL=http://localhost:9/\n' > "$ROOT/deploy.conf"
deploy 10 release "$A2 $W2 $sum"
cp /tmp/deploy.conf "$ROOT/deploy.conf"

title "Release"
cp "$DATA/state.toml" /tmp/before.toml
deploy 0 release "$A2 $W2 $sum"
check "version 2 runs" "$(running)" "$(up "$A2" "$W2")"
release="$ROOT/$(readlink "$ROOT/current")"
check "player data was copied" "$(cmp "$release/state.toml" /tmp/before.toml && echo same)" same
check "the new digests are recorded" "$(grep -c -e "$A2" -e "$W2" "$release/images.env")" 2
check "the previous digests are recorded" "$(grep -c -e "$A1" -e "$W1" "$release/previous.env")" 2
check "the Compose file is recorded" "$(cmp "$release/compose.yaml" "$ROOT/compose.yaml" && echo same)" same
check "the folder is private" "$(stat -c %a "$release")" 700
check "the token is not in the report" "$(grep -c '123:test' /tmp/output || true)" 0

title "A container that restarted some time ago is not a failed release"
docker exec pomrok-web-1 node -e 'process.kill(1, "SIGTERM")'; sleep 8
check "web has restarted once" "$(docker inspect --format '{{.RestartCount}}' pomrok-web-1)" 1
deploy 0 release "$A3 $W2 $sum"
deploy 0 release "$A2 $W2 $sum"

broken() { # <title> <api> <web>
  title "Returns to version 2: $1"
  deploy 20 release "$2 $3 $sum"
  check "version 2 runs" "$(running)" "$(up "$A2" "$W2")"
  check "version 2 is current" "$(grep -c "$A2" "$ROOT/current/images.env")" 1
}
broken "never healthy" "$NEVER" "$W3"
broken "crashes at start" "$CRASH" "$W3"
broken "dies after becoming healthy" "$DIES" "$W3"
broken "fails after becoming healthy, without exiting" "$TURNS_BAD" "$W3"
broken "web page without the game" "$A3" "$NO_GAME"
broken "writes player data and fails" "$WRITES" "$W3"
check "data written since the copy is kept" "$(grep -c 'written by the new version' "$DATA/state.toml")" 1

title "Returns to version 2 when the registry disappears"
(until [[ "$(docker inspect pomrok-api-1 --format '{{.Config.Image}}' 2>/dev/null)" == *"$NEVER" ]]; do sleep 0.2; done; docker stop registry >/dev/null) &
printf 'REGISTRY=localhost:5000\nTELEGRAM_URL=http://localhost:3000/\n' > "$ROOT/deploy.conf"
deploy 20 release "$NEVER $W3 $sum"
wait
check "version 2 runs" "$(running)" "$(up "$A2" "$W2")"
docker start registry >/dev/null; cp /tmp/deploy.conf "$ROOT/deploy.conf"; sleep 2

title "Returns by hand to images that are on the host, without the registry"
docker stop registry >/dev/null
printf 'REGISTRY=localhost:5000\nTELEGRAM_URL=http://localhost:3000/\n' > "$ROOT/deploy.conf"
deploy 0 release "$A1 $W1 $sum"
deploy 0 release "$A2 $W2 $sum"
docker start registry >/dev/null; cp /tmp/deploy.conf "$ROOT/deploy.conf"; sleep 2

title "Leaves a bot alone that was stopped by hand"
docker stop pomrok-api-1 >/dev/null
deploy 10 release "$A3 $W3 $sum"
check "the bot is still stopped" "$(docker inspect --format '{{.State.Status}}' pomrok-api-1)" exited
mv "$DATA/state.toml" /tmp/state.toml
deploy 30 restore ""
check "the reason is player data" "$(grep -c 'state.toml' /tmp/output)" 1
check "no bot was started without player data" "$(docker inspect --format '{{.State.Status}}' pomrok-api-1)" exited
mv /tmp/state.toml "$DATA/state.toml"
deploy 0 restore ""
check "version 2 runs" "$(running)" "$(up "$A2" "$W2")"

title "Refuses a second release at the same time"
(printf '%s\n' "$A3 $W3 $sum" | pomrok-deploy release >/tmp/first-output 2>&1; echo $? > /tmp/first-code) &
sleep 2
deploy 10 release "$A2 $W2 $sum"
wait
check "the first one finished" "$(cat /tmp/first-code)" 0
check "version 3 runs" "$(running)" "$(up "$A3" "$W3")"

title "Finishes when the caller disappears"
mkfifo /tmp/pipe
(trap '' PIPE; printf '%s\n' "$NEVER $W3 $sum" | setsid pomrok-deploy release > /tmp/pipe 2>&1) &
exec 3< /tmp/pipe; head -n 1 <&3 >/dev/null; exec 3<&-
sleep 6; pkill -HUP -f 'pomrok-deploy release' || true; pkill -TERM -f 'pomrok-deploy release' || true
wait || true
check "version 3 is back" "$(running)" "$(up "$A3" "$W3")"

title "Refuses when the containers were changed by hand"
sed "s/@$W3/@$W1/" "$ROOT/current/images.env" > /tmp/by-hand.env
docker compose --project-name pomrok --project-directory "$ROOT" --file "$ROOT/compose.yaml" \
  --env-file "$ROOT/.env" --env-file /tmp/by-hand.env up --detach --wait >/dev/null 2>&1
check "the web page was changed by hand" "$(running)" "$(up "$A3" "$W1")"
deploy 10 release "$A2 $W2 $sum"
deploy 0 restore ""
check "version 3 runs" "$(running)" "$(up "$A3" "$W3")"
docker rm --force pomrok-api-1 pomrok-web-1 >/dev/null
deploy 10 release "$A2 $W2 $sum"                                    # no containers at all
deploy 0 restore ""
check "version 3 runs again" "$(running)" "$(up "$A3" "$W3")"

title "Reports when the previous version does not come back"
touch "$DATA/allowed"
deploy 0 release "$PICKY $W3 $sum"
rm "$DATA/allowed"
deploy 30 release "$CRASH $W3 $sum"
touch "$DATA/allowed"
deploy 0 restore ""
check "it runs again" "$(running)" "$(up "$PICKY" "$W3")"
deploy 0 status ""
check "status names the images" "$(grep -c "$PICKY" /tmp/output)" 1

echo
if [ "$failures" != 0 ]; then echo "$failures checks failed."; exit 1; fi
echo "All checks passed."
