#!/usr/bin/env bash
# Asks the Docker host to release the images listed in images.digest.
# Needs POMROK_DEPLOY_HOST and DEPLOY_KEY (path to the SSH key). The host key must already be in known_hosts.
set -uo pipefail
: "${POMROK_DEPLOY_HOST:?}" "${DEPLOY_KEY:?}"
# shellcheck source=/dev/null
. ./images.digest || exit 1
sum="$(sha256sum deploy/compose.yaml | cut -d ' ' -f 1)"

# The key can run only "pomrok-deploy release" on the host, whatever is asked here.
printf '%s %s %s\n' "$API_DIGEST" "$WEB_DIGEST" "$sum" |
  ssh -T -i "$DEPLOY_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=15 -o ServerAliveInterval=15 "pomrok-deploy@$POMROK_DEPLOY_HOST" | tee deploy-report.txt
code="${PIPESTATUS[1]}"

case "$code" in
  0) echo "The new version is live." ;;
  10) echo "Nothing was changed: the previous version is still running. The reason is above." ;;
  20) echo "The new version did not work. The previous version is running again." ;;
  30) echo "THE GAME IS DOWN: the previous version did not come back. See docs on the Docker host." ;;
  255) echo "The connection to the Docker host failed or was lost. Run \"sudo pomrok-deploy status\" there before trying again." ;;
  *) echo "Unexpected exit code $code. Run \"sudo pomrok-deploy status\" on the Docker host." ;;
esac | tee -a deploy-report.txt
exit "$code"
