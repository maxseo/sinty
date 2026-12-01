import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { listenForRunnerSpawnError, pluginStartSpawnError } from "../host/runner-spawn-error.js";

test("pluginStartSpawnError names the plugin and the errno code", () => {
  const err = Object.assign(new Error("spawn /usr/local/bin/node EAGAIN"), { code: "EAGAIN", errno: -11 });
  assert.match(pluginStartSpawnError("sheet-calc", err).message, /plugin sheet-calc: failed to start \(EAGAIN\): spawn \/usr\/local\/bin\/node EAGAIN/);
  assert.equal(pluginStartSpawnError("office", "boom").message, "plugin office: failed to start: boom");
});

test("listenForRunnerSpawnError keeps a spawn failure from becoming an unhandled error", async () => {
  const child = new EventEmitter();
  const seen: Error[] = [];
  listenForRunnerSpawnError(child, "sheet-calc", (err) => seen.push(err));
  const err = Object.assign(new Error("spawn /usr/local/bin/node EAGAIN"), { code: "EAGAIN", errno: -11, syscall: "spawn /usr/local/bin/node" });
  child.emit("error", err);
  assert.equal(seen.length, 1);
  assert.match(seen[0]!.message, /failed to start \(EAGAIN\)/);
});
