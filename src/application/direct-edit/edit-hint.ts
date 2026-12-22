import { EDIT_HINT_STORAGE_KEY } from "./hint-key";

/** The line « Touche un texte pour le modifier. » of the first pages (028 FR-009). */
export type EditHint = {
  /** A page with direct edits opens: whether it shows the line. */
  onPage(): boolean;
  /** « Compris », or a first direct edit: gone for good on this device. */
  end(): void;
  /** Told once, when it ends. */
  subscribe(listener: () => void): () => void;
};

const PAGES = 3;
const OVER = "over";

type Memory = Pick<Storage, "getItem" | "setItem">;

/** Without a memory it never shows: it would come back on every page. */
export function createEditHint(memory: () => Memory | null): EditHint {
  const listeners = new Set<() => void>();
  let over = false;

  const attempt = <T>(task: (memory: Memory) => T, otherwise: T): T => {
    try {
      const store = memory();
      return store === null ? otherwise : task(store);
    } catch {
      return otherwise;
    }
  };

  return {
    onPage: () =>
      attempt((store) => {
        const stored = store.getItem(EDIT_HINT_STORAGE_KEY);
        const seen = stored === null ? 0 : Number(stored);
        if (over || !(seen < PAGES)) return false;
        store.setItem(EDIT_HINT_STORAGE_KEY, String(seen + 1));
        return true;
      }, false),
    end() {
      if (over) return;
      over = true;
      attempt((store) => store.setItem(EDIT_HINT_STORAGE_KEY, OVER), undefined);
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
