#!/bin/sh
# Patch the live Ingrid deploy tree so the sinty service keeps pids_limit: 1024.
# Does not restart or recreate containers.
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEPLOY=${DEPLOY:-/opt/sinty-0.5.1-web-first-run/app/deploy}
COMPOSITE="$DEPLOY/compose.yml"
OVERLAY="$DEPLOY/compose.runtime-0.5.5.yml"
if [ ! -f "$COMPOSITE" ]; then
  echo "error: $COMPOSITE is missing" >&2
  exit 1
fi
if grep -q '^    pids_limit: 1024$' "$COMPOSITE"; then
  echo "compose.yml already has pids_limit: 1024"
else
  ts=$(date -u +%Y%m%dT%H%M%SZ)
  cp -a "$COMPOSITE" "$COMPOSITE.bak-pids1024-$ts"
  if grep -q '^    pids_limit: [0-9][0-9]*$' "$COMPOSITE"; then
    sed -i 's/^    pids_limit: [0-9][0-9]*$/    pids_limit: 1024/' "$COMPOSITE"
  else
    echo "error: $COMPOSITE has no pids_limit line to replace; edit it by hand" >&2
    exit 1
  fi
  echo "updated $COMPOSITE (backup $COMPOSITE.bak-pids1024-$ts)"
fi
cp -a "$HERE/compose.runtime-0.5.5.yml" "$OVERLAY"
echo "wrote $OVERLAY"
grep -n pids_limit "$COMPOSITE" "$OVERLAY" || true
if command -v docker >/dev/null 2>&1 && docker inspect sinty-sinty-1 >/dev/null 2>&1; then
  echo "running PidsLimit=$(docker inspect sinty-sinty-1 --format '{{.HostConfig.PidsLimit}}')"
  echo "A recreate is needed only if that value is not 1024; this script does not restart Sinty."
fi
