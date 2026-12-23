import {
  isOwnerKind,
  type UnfinishedText,
  type UnfinishedTextStore,
} from "@/application/ports/unfinished-text-store";

export const UNFINISHED_TEXT_PREFIX = "muni.unfinished:";

type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

const keyOf = ({ owner, field }: Pick<UnfinishedText, "owner" | "field">, tab: string): string =>
  `${UNFINISHED_TEXT_PREFIX}${tab}:${owner.kind}:${owner.id}:${field}`;

function readCopy(key: string, value: string | null): UnfinishedText | null {
  const [tab, kind, id, ...names] = key.slice(UNFINISHED_TEXT_PREFIX.length).split(":");
  // A field of a list has its own « : » (« quote:{id} »).
  const field = names.join(":");
  if (!tab || !kind || !id || !field || !isOwnerKind(kind)) return null;
  try {
    const { text, from, at, refused } = JSON.parse(value ?? "null") as Record<string, unknown>;
    if (typeof text !== "string" || typeof from !== "string" || typeof at !== "number") return null;
    return { owner: { kind, id }, field, tab, text, from, at, refused: refused === true };
  } catch {
    return null;
  }
}

/**
 * The words being typed, in local storage (028 D4): written synchronously, so they are there when
 * the system kills the app. Never throws: without storage, only the crash protection is missing.
 */
export function createBrowserUnfinishedTextStore(
  storage: () => StorageLike | null,
): UnfinishedTextStore {
  let closed = false;

  function attempt<T>(task: (store: StorageLike) => T, otherwise: T): T {
    try {
      const store = storage();
      return store === null ? otherwise : task(store);
    } catch {
      return otherwise;
    }
  }

  return {
    write(copy) {
      if (closed) return;
      const { text, from, at, refused } = copy;
      attempt((store) => {
        store.setItem(keyOf(copy, copy.tab), JSON.stringify({ text, from, at, refused }));
      }, undefined);
    },
    remove(ref, tab) {
      attempt((store) => store.removeItem(keyOf(ref, tab)), undefined);
    },
    list: () =>
      attempt((store) => {
        const copies: UnfinishedText[] = [];
        for (let index = 0; index < store.length; index += 1) {
          const key = store.key(index);
          if (key === null || !key.startsWith(UNFINISHED_TEXT_PREFIX)) continue;
          const copy = readCopy(key, store.getItem(key));
          if (copy !== null) copies.push(copy);
        }
        return copies;
      }, []),
    close() {
      closed = true;
    },
  };
}
