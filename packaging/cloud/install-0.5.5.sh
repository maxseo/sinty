#!/bin/sh
# Tracked successor to the untracked build/cloud-055-install.sh.
# Always keeps pids_limit at 1024 and refuses to tag sinty:0.5.5-linux without
# the plugin-runner spawn-error fix.
# Does not recreate sinty-sinty-1 unless you pass --recreate.
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEPLOY=${DEPLOY:-/opt/sinty-0.5.1-web-first-run/app/deploy}
RECREATE=0
CONTEXT=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --recreate) RECREATE=1; shift ;;
    --context) CONTEXT=${2:?--context needs a directory}; shift 2 ;;
    -h|--help)
      echo "usage: install-0.5.5.sh [--context DIR] [--recreate]"
      echo "  --context DIR  docker build -t sinty:0.5.5-linux DIR after applying the spawn fix"
      echo "  --recreate     docker compose up -d --no-deps --no-build --force-recreate sinty"
      exit 0
      ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [ -n "$CONTEXT" ]; then
  tree=$CONTEXT
  if [ -d "$CONTEXT/overlay" ] && [ ! -d "$CONTEXT/packages" ]; then
    echo "error: $CONTEXT looks like the old 0.5.5 overlay tarball layout."
    echo "Apply the spawn fix to a full /opt/sinty tree (or an image FROM 0.5.5 that already includes it),"
    echo "not a raw sinty-055.tar context."
    exit 1
  fi
  if [ -d "$CONTEXT/packages/core/dist/host" ]; then
    tree=$CONTEXT
  elif [ -d "$CONTEXT/opt/sinty/packages/core/dist/host" ]; then
    tree=$CONTEXT/opt/sinty
  else
    echo "error: cannot find packages/core/dist/host under $CONTEXT" >&2
    exit 1
  fi
  node "$HERE/apply-runner-spawn-fix.mjs" "$tree"
  if ! grep -q listenForRunnerSpawnError "$tree/packages/core/dist/host/host.js"; then
    echo "error: spawn fix did not land in $tree" >&2
    exit 1
  fi
  docker build -t sinty:0.5.5-linux "$CONTEXT"
fi

sh "$HERE/ensure-pids-limit.sh"

if command -v docker >/dev/null 2>&1 && docker image inspect sinty:0.5.5-linux >/dev/null 2>&1; then
  if ! docker run --rm --entrypoint grep sinty:0.5.5-linux -q listenForRunnerSpawnError /opt/sinty/packages/core/dist/host/host.js; then
    echo "error: image sinty:0.5.5-linux lacks listenForRunnerSpawnError; refusing to continue" >&2
    echo "Run: node apply-runner-spawn-fix.mjs against a 0.5.5 tree, then docker build -t sinty:0.5.5-linux." >&2
    exit 1
  fi
  echo "image sinty:0.5.5-linux contains the spawn-error fix"
fi

if [ "$RECREATE" -eq 1 ]; then
  cd "$DEPLOY"
  docker compose -p sinty -f compose.yml -f compose.runtime-0.5.5.yml up -d --no-deps --no-build --force-recreate sinty
else
  echo "compose files updated; container not recreated (pass --recreate if Docker PidsLimit is still 256)"
fi
