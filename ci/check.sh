#!/usr/bin/env bash
# Runs the checks inside the "source" image: ci/check.sh lint|test <image>
set -euo pipefail
image="$2"
name="pomrok-check-$1-$$"
trap 'docker rm --force --volumes "$name" >/dev/null 2>&1 || true' EXIT

case "$1" in
  lint) docker run --name "$name" "$image" sh -c 'npm run lint && npm run check' ;;
  test)
    code=0
    docker run --name "$name" "$image" \
      npx vitest run --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml || code=$?
    # The report is copied even when tests failed, so that Jenkins can show which ones.
    mkdir -p reports
    docker cp "$name:/app/reports/junit.xml" reports/junit.xml
    exit "$code"
    ;;
  *) echo "usage: ci/check.sh lint|test <image>" >&2; exit 2 ;;
esac
