export type Serialized = <R>(task: () => Promise<R>) => Promise<R>;

/** One write at a time on this page: the stamps follow the order of the gestures. */
export function createWriteQueue(): Serialized {
  let queue: Promise<unknown> = Promise.resolve();
  return (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
}
