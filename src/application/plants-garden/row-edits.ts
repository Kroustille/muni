/** What was there, and what is there now: the same row when nothing changed. */
export type RowWrite<T> = { before: T; after: T };

type SyncedRow = { deletedAt: string | null; fieldsUpdatedAt: Record<string, string> };

export type RowEdits<T, Patch> = {
  /** `change` may run twice and must not await: keep it a pure function. */
  edit(id: string, change: (current: T) => Patch): Promise<RowWrite<T>>;
  remove(id: string): Promise<T>;
  restore(id: string): Promise<T>;
};

/**
 * Every change of an existing plant or culture: computed on the row as it is now, in the
 * transaction that queues it, so that no other write is lost. Only the fields whose value changed
 * are written, each with a fresh stamp.
 */
export function createRowEdits<T extends SyncedRow, Patch>(deps: {
  store: {
    get(id: string): Promise<T | undefined>;
    update(id: string, change: (current: T) => T | null): Promise<RowWrite<T> | undefined>;
  };
  /** What a patch stores: trimmed texts, and only what it names. */
  clean(patch: Patch): Partial<T>;
  /** Throws on a row that breaks a rule. */
  parse(row: T): T;
  nextStamp(): Promise<string>;
  now(): number;
  notFound: string;
}): RowEdits<T, Patch> {
  const changedFields = (current: T, fields: Partial<T>) =>
    (Object.keys(fields) as (keyof T & string)[]).filter(
      (field) => JSON.stringify(fields[field]) !== JSON.stringify(current[field]),
    );

  const withChanges = (current: T, fields: Partial<T>, stamp: string): T | null => {
    const changed = changedFields(current, fields);
    if (changed.length === 0) return null;
    return deps.parse({
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, fields[field]])),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    });
  };

  let queue: Promise<unknown> = Promise.resolve();
  /** One write at a time on this page: the stamps follow the order of the gestures. */
  const serialized = <R>(task: () => Promise<R>): Promise<R> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  /** The first read draws no stamp when nothing changes; `fieldsOf` runs again on the row then. */
  const write = (id: string, fieldsOf: (current: T) => Partial<T>): Promise<RowWrite<T>> =>
    serialized(async () => {
      const seen = await deps.store.get(id);
      if (seen === undefined) throw new Error(deps.notFound);
      if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
      const stamp = await deps.nextStamp();
      const written = await deps.store.update(id, (current) =>
        withChanges(current, fieldsOf(current), stamp),
      );
      if (written === undefined) throw new Error(deps.notFound);
      return written;
    });

  return {
    edit: (id, change) =>
      write(id, (current) => {
        if (current.deletedAt !== null) throw new Error(deps.notFound);
        return deps.clean(change(current));
      }),

    async remove(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      const { after } = await write(id, (current) =>
        current.deletedAt === null ? ({ deletedAt } as Partial<T>) : {},
      );
      return after;
    },

    restore: async (id) => (await write(id, () => ({ deletedAt: null }) as Partial<T>)).after,
  };
}

/** Blank reads as none. */
export const optionalText = (value: string | null): string | null => value?.trim() || null;
