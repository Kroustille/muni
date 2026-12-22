import type { UndoableChange, UndoHandoffStore } from "@/application/ports/undo-handoff";

export const UNDO_HANDOFF_KEY = "muni.undo.next-page";
export const UNDO_HANDOFF_MAX_AGE_MS = 30_000;

type Step = UndoableChange["undo"][number];
type SessionStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** JSON has no `undefined`, and « Annuler » must put a missing value back as missing. */
type StoredStep = Step & { missing?: string[] };
type Stored = Omit<UndoableChange, "undo"> & { at: number; undo: StoredStep[] };

export type SessionUndoHandoffDeps = {
  /** The tab's own storage: the change never outlives the tab. May throw when blocked. */
  storage: () => SessionStorageLike | null;
  now: () => number;
};

function toStored(step: Step): StoredStep {
  if (step.kind !== "fields") return step;
  const missing = Object.keys(step.values).filter((key) => step.values[key] === undefined);
  return missing.length === 0 ? step : { ...step, missing };
}

function fromStored({ missing, ...step }: StoredStep): Step {
  if (step.kind !== "fields" || missing === undefined) return step as Step;
  const values: Record<string, unknown> = { ...step.values };
  for (const key of missing) values[key] = undefined;
  return { ...step, values };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOwner = (value: unknown): boolean =>
  isObject(value) && typeof value.kind === "string" && typeof value.id === "string";

function isStoredStep(value: unknown): value is StoredStep {
  if (!isObject(value)) return false;
  const { kind, missing } = value;
  if (missing !== undefined && !(Array.isArray(missing) && missing.every(isString))) return false;
  if (kind === "fields") return isOwner(value.owner) && isObject(value.values);
  if (kind === "restore") return isOwner(value.owner);
  return (
    kind === "remove_if_unused" &&
    (value.entity === "person" || value.entity === "place") &&
    isString(value.id)
  );
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isStored(value: unknown): value is Stored {
  return (
    isObject(value) &&
    typeof value.at === "number" &&
    isString(value.message) &&
    (value.note === undefined || isString(value.note)) &&
    Array.isArray(value.undo) &&
    value.undo.length > 0 &&
    value.undo.every(isStoredStep)
  );
}

export function createSessionUndoHandoff({
  storage,
  now,
}: SessionUndoHandoffDeps): UndoHandoffStore {
  let closed = false;

  /** Storage may be blocked or full: « Annuler » then ends with its page. */
  function attempt<R>(task: (store: SessionStorageLike) => R): R | null {
    try {
      const store = storage();
      return store === null ? null : task(store);
    } catch {
      return null;
    }
  }

  function read(): UndoableChange | null {
    return attempt((store) => {
      const parsed: unknown = JSON.parse(store.getItem(UNDO_HANDOFF_KEY) ?? "null");
      if (!isStored(parsed)) return null;
      const age = now() - parsed.at;
      if (age < 0 || age > UNDO_HANDOFF_MAX_AGE_MS) return null;
      const { message, note, undo } = parsed;
      return { message, undo: undo.map(fromStored), ...(note === undefined ? {} : { note }) };
    });
  }

  const forget = () => attempt((store) => store.removeItem(UNDO_HANDOFF_KEY));

  return {
    save({ message, note, undo }) {
      if (closed) return;
      const stored: Stored = { at: now(), message, note, undo: undo.map(toStored) };
      attempt((store) => store.setItem(UNDO_HANDOFF_KEY, JSON.stringify(stored)));
    },

    take() {
      const change = read();
      forget();
      return change;
    },

    waiting: () => read() !== null,

    close() {
      closed = true;
      forget();
    },
  };
}
