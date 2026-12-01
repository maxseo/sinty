# Plugin runner spawn errors no longer crash the core

- Date: 2026-12-01
- Area: `packages/core` (`PluginProcess.start`, `runner-spawn-error`)
- Plan step: none
- Commits: this commit
- PR: (open)

## What and why

When the plugin runner `fork` failed with EAGAIN (the Docker `pids_limit` counts threads and a 256 cap was already tight at idle), Node emitted `error` on the `ChildProcess`. `start()` listened for `message` and `exit` only. An unhandled `error` took down the whole Sinty process (`Unhandled 'error' event`, exit code 1). The cloud container then restarted itself. That happened while starting a staged agent plugin after `shell.run` could not fork.

`reload` and `startDetached` already treat a rejected `start()` as a plugin failure. They never got the chance: the process died first.

## Files touched

- `packages/core/src/host/runner-spawn-error.ts` — `pluginStartSpawnError`, `listenForRunnerSpawnError`
- `packages/core/src/host/host.ts` — listen for `error` during start, log, reject `start()`, also catch a failed `init` send
- `packages/core/src/__tests__/runner-spawn-error.test.ts`

## Design decisions

- The listener stays on the child for its life, so a late `error` is also logged instead of crashing the core. After `start()` has settled, a later error only logs; it does not reject the already-resolved promise.
- The message includes the errno `code` (`EAGAIN`) so logs match the kernel/cgroup failure.
- Cloud `pids_limit` is raised separately to 1024. This change is the code-side guard, not a substitute for a usable cap.

## Rejected alternatives

- Catching only EAGAIN. Any unhandled `error` on the runner would still kill the core.
- Leaving the listener off after a successful start. A later spawn-style `error` would still be unhandled.

## Migration notes

None. Source change only; the live 0.5.5 image needs the compiled `host.js` (and `integrity.json` hash) patched or rebuilt, or the next image will lose an in-container patch.

## Known limitations

- Hitting the process cap can still prevent a plugin or `shell.run` from starting. The core stays up and reports the failure.
- This does not raise `pids_limit`.

## How to test

- `packages/core` test `runner-spawn-error`: the helper names EAGAIN, and `listenForRunnerSpawnError` on an EventEmitter consumes `error` so it does not become unhandled.
