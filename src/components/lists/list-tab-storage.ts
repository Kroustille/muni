import type { ItemType } from "@/domain/item";

/** Last tab chosen per list, on this device only (016 FR-030). */
export function listTabStorageKey(type: ItemType): string {
  return `muni-list-tab:${type}`;
}

type TabStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): TabStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Remembered tab id, or null when nothing is stored or storage is unavailable. */
export function readRememberedTab(
  type: ItemType,
  storage: TabStorage | null = browserStorage(),
): string | null {
  try {
    return storage?.getItem(listTabStorageKey(type)) ?? null;
  } catch {
    return null;
  }
}

/** Stores the tab; private browsing or a full quota simply means it is not remembered. */
export function rememberTab(
  type: ItemType,
  tab: string,
  storage: TabStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(listTabStorageKey(type), tab);
  } catch {
    // Not remembering a tab is harmless.
  }
}
