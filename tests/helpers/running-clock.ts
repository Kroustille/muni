/** A server clock that starts at `from` and runs, as a real one: a pull comes after a push. */
export function runningClock(from: Date): () => Date {
  const startedAt = performance.now();
  return () => new Date(from.getTime() + Math.floor(performance.now() - startedAt));
}
