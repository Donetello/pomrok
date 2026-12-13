#!/usr/bin/env bash
# Pushes the tested images to Harbor: ci/publish.sh <build id>
# Needs HARBOR_REGISTRY, REG_USR and REG_PSW. Writes the digests to images.digest.
set -euo pipefail
: "${HARBOR_REGISTRY:?Set it in Manage Jenkins > System > Global properties}" "${REG_USR:?}" "${REG_PSW:?}"
rm -f images.digest
DOCKER_CONFIG="$(mktemp -d)"
export DOCKER_CONFIG
repository="" tag=""
# After a failed push the local name would stay for good and fill the disk that Harbor uses too.
trap 'rm -rf "$DOCKER_CONFIG"; [ -z "$repository" ] || docker image rm "$repository:$tag" >/dev/null 2>&1 || true' EXIT
printf '%s' "$REG_PSW" | docker login --username "$REG_USR" --password-stdin "$HARBOR_REGISTRY" >/dev/null 2>&1 ||
  { echo "Harbor at $HARBOR_REGISTRY refused the login or does not answer." >&2; exit 1; }

tag="$1-$(git rev-parse --short=8 HEAD)"
for service in api web; do
  repository="$HARBOR_REGISTRY/pomrok/$service"
  docker tag "pomrok-$service:$1" "$repository:$tag"
  docker push --quiet "$repository:$tag"
  digest="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$repository:$tag" |
    sed -n "s|^$repository@||p" | head -n 1)"
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "No digest for $repository:$tag" >&2; exit 1; }
  echo "${service^^}_DIGEST=$digest" >> images.digest
  docker image rm "$repository:$tag" >/dev/null # only this name; the image stays in Harbor
done
cat images.digest
