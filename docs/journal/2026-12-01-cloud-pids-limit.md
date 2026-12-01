# Cloud pids_limit 1024

- Date: 2026-12-01
- Area: `packaging/cloud` (Linux Docker compose on Ingrid)
- Plan step: none
- Commits: this commit
- PR: (open)

## What and why

The `sinty` service in the cloud compose file had `pids_limit: 256`. cgroup v2 counts threads. A typical idle 0.5.5 process set already used about 172 of those. `shell.run` and plugin starts then failed with EAGAIN. The compose tree lived only on the host, at `/opt/sinty-0.5.1-web-first-run/app/deploy/`, so a later overlay or a restore of the 0.5.1 `compose.yml` could put 256 back.

The live files were already patched to 1024. This directory is the git source of truth for that cap and for how a later 0.5.5 image build must keep the plugin-runner spawn-error fix.

## Files touched

- `packaging/cloud/compose.yml` — template with `pids_limit: 1024`
- `packaging/cloud/compose.runtime-0.5.5.yml` — image `sinty:0.5.5-linux` and `pids_limit: 1024`
- `packaging/cloud/ensure-pids-limit.sh` — patches the live deploy tree without restarting
- `packaging/cloud/apply-runner-spawn-fix.mjs` — patches `host.js` / `integrity.json` on a 0.5.5 tree
- `packaging/cloud/install-0.5.5.sh` — successor to the untracked `build/cloud-055-install.sh`

## Design decisions

- The cap stays 1024, not unlimited: the core should still fail a spawn cleanly rather than create unbounded processes.
- `ensure-pids-limit.sh` does not recreate the container. Recreate only when Docker still reports `PidsLimit=256`.
- Image rebuilds must not use `sinty-055.tar` / `build/cloud-055-install.sh` as-is: that tarball predates the spawn-error fix. `install-0.5.5.sh` refuses to tag `sinty:0.5.5-linux` unless `listenForRunnerSpawnError` is in `host.js`.

## Rejected alternatives

- Putting compose only in the gitignored `build/` folder. The next machine would lose it.
- Replacing the live `compose.yml` wholesale from git. That file also holds host-specific environment; the script only patches `pids_limit` and refreshes the runtime overlay.

## Migration notes

On Ingrid the live cap is already 1024. Run `ensure-pids-limit.sh` after a future compose restore. Do not restart just to copy these files.

## Known limitations

- A `docker build -t sinty:0.5.5-linux` from an old tarball still overwrites the image if someone runs it by hand, bypassing `install-0.5.5.sh`.
- `packaging/cloud/compose.yml` is a template without the host Caddyfile or secrets.

## How to test

- `grep pids_limit packaging/cloud/compose.yml packaging/cloud/compose.runtime-0.5.5.yml` shows 1024.
- `node packaging/cloud/apply-runner-spawn-fix.mjs` on a copy of the 0.5.5 `host.js` inserts `listenForRunnerSpawnError`.
