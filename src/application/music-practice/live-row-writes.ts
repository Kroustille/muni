import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";

type Row = { id: string; deletedAt: string | null; fieldsUpdatedAt: Record<string, string> };
export type RowWrite<T> = { before: T; after: T };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Every write to an existing row (028): one at a time, computed on the row as it is now, again
 * inside the transaction that queues it for the push, so that nothing written meanwhile is lost.
 * Only what changed is written and stamped; when nothing did, `after` is `before`.
 */
export function createRowWrites<T extends Row>(deps: {
  store: Pick<SyncedLocalStore<T>, "get" | "update">;
  stamp(): Promise<string>;
  /** Checks the whole row; throws what refuses it. */
  parse(row: T): T;
  notFound: string;
}) {
  let queue: Promise<unknown> = Promise.resolve();

  const changedFields = (current: T, fields: Partial<T>): (keyof T & string)[] =>
    (Object.keys(fields) as (keyof T & string)[]).filter(
      (field) => fields[field] !== undefined && !same(fields[field], current[field]),
    );

  function withChanges(current: T, fields: Partial<T>, stamp: string): T | null {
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
  }

  /** `fieldsOf` may run twice and must not await: a pure function. */
  const write = (id: string, fieldsOf: (current: T) => Partial<T>): Promise<RowWrite<T>> => {
    const task = async (): Promise<RowWrite<T>> => {
      const seen = await deps.store.get(id);
      if (seen === undefined) throw new Error(deps.notFound);
      if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
      const stamp = await deps.stamp();
      const written = await deps.store.update(id, (current) =>
        withChanges(current, fieldsOf(current), stamp),
      );
      if (written === undefined) throw new Error(deps.notFound);
      return written;
    };
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    write,
    /** The same, on a live row only. */
    edit: (id: string, fieldsOf: (current: T) => Partial<T>): Promise<RowWrite<T>> =>
      write(id, (current) => {
        if (current.deletedAt !== null) throw new Error(deps.notFound);
        return fieldsOf(current);
      }),
  };
}
