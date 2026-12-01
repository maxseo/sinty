# Cloud Linux deploy (Ingrid)

This directory is the git source of truth for the Linux Docker compose settings
used on the cloud host (`https://app.syntoffice.ru`, container `sinty-sinty-1`).

The live files on the server still live at
`/opt/sinty-0.5.1-web-first-run/app/deploy/`
(a tree from the 0.5.1 web-first-run package, not previously tracked here).
Copy or apply from this directory instead of editing the server tree by hand.

## `pids_limit: 1024`

cgroup v2 counts **threads**, not just processes. The previous cap of 256 was
already about two-thirds used when the harness was idle (one Node runner per
plugin). At 256, `shell.run` and plugin starts failed with EAGAIN, and an
unhandled `error` on the plugin runner took the core down. Keep `pids_limit`
at 1024 on the `sinty` service in both `compose.yml` and
`compose.runtime-0.5.5.yml`.

Apply without rebuilding the image:

```sh
# on the cloud host, from this directory or a checkout of it
DEPLOY=/opt/sinty-0.5.1-web-first-run/app/deploy sh ensure-pids-limit.sh
```

The script patches the live compose files and does **not** restart the
container. A recreate is only needed if Docker still reports `PidsLimit=256`.

## Plugin runner spawn fix

`packages/core` logs and rejects a failed `fork` of the plugin runner
(including EAGAIN) instead of exiting the whole process. That source lives
in git; the live 0.5.5 image also has a thin overlay of the compiled files.

Do **not** rebuild `sinty:0.5.5-linux` from the old context tarball
(`sinty-055.tar`) or from `build/cloud-055-install.sh` / `build/mail-024-install.sh`.
Those recipes tag `sinty:0.5.5-linux` without this fix and may rewrite the
runtime overlay without `pids_limit: 1024`.

To put the spawn fix into an existing 0.5.5 tree or image build context:

```sh
node apply-runner-spawn-fix.mjs /path/to/opt/sinty
```

That patches `packages/core/dist/host/host.js`, writes
`runner-spawn-error.js`, and updates `integrity.json`. A later
`docker build -t sinty:0.5.5-linux` must include this step, or start FROM an
image that already contains `listenForRunnerSpawnError`.

`install-0.5.5.sh` is the tracked successor to the old one-shot install
script: it always writes `pids_limit: 1024` and refuses to tag a 0.5.5 image
that lacks the spawn fix. It does not recreate the container unless you pass
`--recreate`.
