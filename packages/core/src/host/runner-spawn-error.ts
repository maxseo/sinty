/** Failed fork/spawn of the plugin runner, including EAGAIN when the process cap is hit. */
export function pluginStartSpawnError(plugin: string, err: unknown): Error {
  const e = err instanceof Error ? err : new Error(String(err));
  const code = typeof (e as NodeJS.ErrnoException).code === "string" ? (e as NodeJS.ErrnoException).code : undefined;
  return new Error(code ? `plugin ${plugin}: failed to start (${code}): ${e.message}` : `plugin ${plugin}: failed to start: ${e.message}`);
}

/** Handle ChildProcess `error` so a failed spawn cannot become an unhandled event and take down the core. */
export function listenForRunnerSpawnError(
  child: { on(event: "error", listener: (err: unknown) => void): void },
  plugin: string,
  onError: (err: Error) => void,
): void {
  child.on("error", (err) => onError(pluginStartSpawnError(plugin, err)));
}
