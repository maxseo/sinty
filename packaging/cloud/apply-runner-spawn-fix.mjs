#!/usr/bin/env node
// Patch a Sinty 0.5.5 install tree so a failed plugin-runner fork cannot crash the core.
// Usage: node apply-runner-spawn-fix.mjs /path/to/opt/sinty
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
if (!root) {
  console.error("usage: node apply-runner-spawn-fix.mjs /path/to/opt/sinty");
  process.exit(2);
}
const hostPath = join(root, "packages/core/dist/host/host.js");
const helperPath = join(root, "packages/core/dist/host/runner-spawn-error.js");
const integrityPath = join(root, "integrity.json");
if (!existsSync(hostPath) || !existsSync(integrityPath)) {
  console.error(`error: expected ${hostPath} and ${integrityPath}`);
  process.exit(1);
}

const helper = `/** Failed fork/spawn of the plugin runner, including EAGAIN when the process cap is hit. */
export function pluginStartSpawnError(plugin, err) {
    const e = err instanceof Error ? err : new Error(String(err));
    const code = typeof e.code === "string" ? e.code : undefined;
    return new Error(code ? \`plugin \${plugin}: failed to start (\${code}): \${e.message}\` : \`plugin \${plugin}: failed to start: \${e.message}\`);
}
/** Handle ChildProcess \`error\` so a failed spawn cannot become an unhandled event and take down the core. */
export function listenForRunnerSpawnError(child, plugin, onError) {
    child.on("error", (err) => onError(pluginStartSpawnError(plugin, err)));
}
`;

function replaceOnce(haystack, needle, replacement, label) {
  const i = haystack.indexOf(needle);
  if (i < 0) {
    console.error(`error: ${label} not found; refusing to patch`);
    process.exit(1);
  }
  if (haystack.indexOf(needle, i + 1) !== -1) {
    console.error(`error: ${label} matched more than once; refusing to patch`);
    process.exit(1);
  }
  return haystack.slice(0, i) + replacement + haystack.slice(i + needle.length);
}

let host = readFileSync(hostPath, "utf8");
if (host.includes("listenForRunnerSpawnError")) {
  console.log("host.js already has listenForRunnerSpawnError");
} else {
  host = replaceOnce(
    host,
    'import { findPlugin, pluginDataDir, resolveFsGrants } from "./manifest.js";',
    'import { findPlugin, pluginDataDir, resolveFsGrants } from "./manifest.js";\nimport { listenForRunnerSpawnError, pluginStartSpawnError } from "./runner-spawn-error.js";',
    "import anchor",
  );

  const startNeedle = `        child.on("message", (msg) => this.onMessage(msg));
        child.on("exit", (code) => this.onExit(code));
        const ready = new Promise((resolveReady, reject) => {
            const timer = setTimeout(() => reject(new Error(\`plugin \${this.name}: no ready within \${READY_TIMEOUT_MS} ms\`)), READY_TIMEOUT_MS);
`;
  const startRepl = `        child.on("message", (msg) => this.onMessage(msg));
        child.on("exit", (code) => this.onExit(code));
        let rejectStart;
        listenForRunnerSpawnError(child, this.name, (err) => {
            this.events.log(this.name, "error", err.message);
            rejectStart?.(err);
        });
        const ready = new Promise((resolveReady, reject) => {
            const timer = setTimeout(() => reject(new Error(\`plugin \${this.name}: no ready within \${READY_TIMEOUT_MS} ms\`)), READY_TIMEOUT_MS);
            const fail = (err) => {
                if (!rejectStart)
                    return;
                rejectStart = undefined;
                clearTimeout(timer);
                reject(err);
            };
            rejectStart = fail;
`;
  host = replaceOnce(host, startNeedle, startRepl, "start() anchor");

  const resolveNeedle = `                    resolveReady();
                }
                else if (msg.t === "fatal") {
                    clearTimeout(timer);
                    child.off("message", onMsg);
                    reject(new Error(\`plugin \${this.name}: \${msg.error.message}\`));
                }
            };
            child.on("message", onMsg);
            child.once("exit", (code) => {
                clearTimeout(timer);
                reject(new Error(\`plugin \${this.name}: exited with \${code} during start\`));
            });
        });
`;
  const resolveRepl = `                    rejectStart = undefined;
                    resolveReady();
                }
                else if (msg.t === "fatal") {
                    fail(new Error(\`plugin \${this.name}: \${msg.error.message}\`));
                }
            };
            child.on("message", onMsg);
            child.once("exit", (code) => {
                fail(new Error(\`plugin \${this.name}: exited with \${code} during start\`));
            });
        });
`;
  host = replaceOnce(host, resolveNeedle, resolveRepl, "ready/fatal/exit anchor");

  const sendNeedle = `        this.send({
            t: "init",
`;
  const sendRepl = `        try {
            this.send({
            t: "init",
`;
  host = replaceOnce(host, sendNeedle, sendRepl, "init send anchor");

  const awaitNeedle = `            paths: { workspace: this.paths.workspace, skills: this.paths.skills, plugin: this.loaded.dir, data: pluginDataDir(this.paths, m.name) },
        });
        await ready;
`;
  const awaitRepl = `            paths: { workspace: this.paths.workspace, skills: this.paths.skills, plugin: this.loaded.dir, data: pluginDataDir(this.paths, m.name) },
        });
        }
        catch (e) {
            const err = pluginStartSpawnError(this.name, e);
            this.events.log(this.name, "error", err.message);
            if (rejectStart)
                rejectStart(err);
            else
                throw err;
        }
        await ready;
`;
  host = replaceOnce(host, awaitNeedle, awaitRepl, "await ready anchor");
  writeFileSync(hostPath, host);
  console.log(`patched ${hostPath}`);
}

writeFileSync(helperPath, helper);
const integrity = JSON.parse(readFileSync(integrityPath, "utf8"));
if (!integrity.files || typeof integrity.files !== "object") {
  console.error("error: integrity.json has no files map");
  process.exit(1);
}
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
integrity.files["packages/core/dist/host/host.js"] = sha(hostPath);
integrity.files["packages/core/dist/host/runner-spawn-error.js"] = sha(helperPath);
writeFileSync(integrityPath, JSON.stringify(integrity, null, 2) + "\n");
console.log(`updated ${integrityPath}`);
console.log(`host.js ${integrity.files["packages/core/dist/host/host.js"]}`);
console.log(`runner-spawn-error.js ${integrity.files["packages/core/dist/host/runner-spawn-error.js"]}`);
