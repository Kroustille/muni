/**
 * Serialized writes per key (019 research R11): one queue per workout, say. Each write starts
 * after the previous one of its key has settled, so it reads what that one stored. A waiting
 * write for a field is replaced by a newer one for the same field (typing « 8 » then « 80 »
 * writes once). Errors go to `onError` and the write resolves as failed: nothing rejects.
 */
export type SerialWriteResult<T> =
  | {
      status: "written";
      value: T;
      /** False when another write of the same key was queued after this one. */
      latest: boolean;
    }
  | { status: "replaced" }
  | { status: "failed"; error: unknown };

export type SerialWriter = {
  enqueue<T>(
    key: string,
    write: () => Promise<T>,
    options?: { field?: string },
  ): Promise<SerialWriteResult<T>>;
  /** Waits for every write queued so far, for one key or for all of them. */
  flush(key?: string): Promise<void>;
  /** Writes of a key that have not settled yet. */
  pending(key: string): number;
};

type Waiting = { field?: string; replaced: boolean };

type Queue = { tail: Promise<void>; waiting: Waiting[]; queued: number; settled: number };

export function createSerialWriter(deps: {
  onError: (error: unknown, key: string) => void;
}): SerialWriter {
  const queues = new Map<string, Queue>();

  const queueOf = (key: string): Queue => {
    let queue = queues.get(key);
    if (queue === undefined) {
      queue = { tail: Promise.resolve(), waiting: [], queued: 0, settled: 0 };
      queues.set(key, queue);
    }
    return queue;
  };

  return {
    enqueue(key, write, options) {
      const queue = queueOf(key);
      const field = options?.field;
      if (field !== undefined) {
        for (const other of queue.waiting) {
          if (other.field === field) other.replaced = true;
        }
      }
      const entry: Waiting = { field, replaced: false };
      queue.waiting.push(entry);
      queue.queued += 1;
      const position = queue.queued;

      type Result = SerialWriteResult<Awaited<ReturnType<typeof write>>>;
      let settle!: (result: Result) => void;
      const result = new Promise<Result>((resolve) => {
        settle = resolve;
      });
      queue.tail = queue.tail.then(async () => {
        queue.waiting.splice(queue.waiting.indexOf(entry), 1);
        try {
          if (entry.replaced) {
            settle({ status: "replaced" });
            return;
          }
          const value = await write();
          settle({ status: "written", value, latest: queue.queued === position });
        } catch (error) {
          deps.onError(error, key);
          settle({ status: "failed", error });
        } finally {
          queue.settled += 1;
        }
      });
      return result;
    },

    async flush(key) {
      const targets = key === undefined ? [...queues.values()] : [queueOf(key)];
      await Promise.all(targets.map((queue) => queue.tail));
    },

    pending(key) {
      const queue = queues.get(key);
      return queue === undefined ? 0 : queue.queued - queue.settled;
    },
  };
}
