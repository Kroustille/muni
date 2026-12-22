import type { DirectEditBackend } from "@/components/direct-edit/direct-edit-backend";
import { getUnfinishedTexts } from "@/composition/client";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";

/**
 * The trial page's data (028 T2822, deleted by T2832): in memory, never synced. Only the « app
 * tuée » block is kept in local storage, since it is about what a killed app finds again.
 */
export type TrialId = "title" | "long" | "add" | "under" | "ground" | "toast" | "killed";

const IDS: Record<TrialId, string> = {
  title: "00000000-0000-4000-8000-000000000001",
  long: "00000000-0000-4000-8000-000000000002",
  add: "00000000-0000-4000-8000-000000000003",
  under: "00000000-0000-4000-8000-000000000004",
  ground: "00000000-0000-4000-8000-000000000005",
  toast: "00000000-0000-4000-8000-000000000006",
  killed: "00000000-0000-4000-8000-000000000007",
};
export const trialOwner = (id: TrialId) => ({ kind: "souvenir", id: IDS[id] }) as const;

const KILLED_KEY = "muni.essai-saisie";
const LONG_TEXT_LENGTH = 9_900;

function longText(): string {
  const samples = [
    t("edit.trial.sample.1"),
    t("edit.trial.sample.2"),
    t("edit.trial.sample.3"),
    t("edit.trial.sample.4"),
  ];
  let text = "";
  for (let index = 0; text.length < LONG_TEXT_LENGTH; index += 1)
    text += `${index === 0 ? "" : "\n\n"}${index + 1}. ${samples[index % samples.length]}`;
  return text.slice(0, LONG_TEXT_LENGTH).trimEnd();
}

const souvenir = (id: string, title: string, body: string | null): Souvenir => ({
  id,
  title,
  body,
  occurredOn: "2026-07-14",
  mood: null,
  place: null,
  favourite: false,
  links: [],
  createdAt: "2026-07-14T20:00:00.000Z",
  deletedAt: null,
  fieldsUpdatedAt: {},
});

function firstRows(): Record<string, Souvenir> {
  const title = t("edit.trial.sample.title");
  const short = t("edit.trial.sample.2");
  const rows = [
    souvenir(IDS.title, title, null),
    souvenir(IDS.long, title, longText()),
    souvenir(IDS.add, title, null),
    souvenir(IDS.under, title, short),
    souvenir(IDS.ground, title, short),
    souvenir(IDS.toast, title, t("edit.trial.sample.3")),
    souvenir(IDS.killed, title, short),
  ];
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

type TrialState = {
  rows: Record<string, Souvenir>;
  saves: number;
  /** What happened in each block, last first. */
  lines: Partial<Record<TrialId, readonly string[]>>;
};
const LINES_SHOWN = 4;

let state: TrialState = { rows: firstRows(), saves: 0, lines: {} };
const listeners = new Set<() => void>();

function put(next: Partial<TrialState>): void {
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}

export const trialStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => state,
  say(id: TrialId, line: string) {
    const lines = [line, ...(state.lines[id] ?? [])].slice(0, LINES_SHOWN);
    put({ lines: { ...state.lines, [id]: lines } });
  },
  /** The words the killed app had saved; true when there were some. */
  readKilled(): boolean {
    const body = window.localStorage.getItem(KILLED_KEY);
    const row = state.rows[IDS.killed];
    if (body === null || body === row.body) return false;
    put({ rows: { ...state.rows, [IDS.killed]: { ...row, body } } });
    return true;
  },
  reset() {
    window.localStorage.removeItem(KILLED_KEY);
    getUnfinishedTexts().forget({ owner: trialOwner("killed"), field: "body" });
    put({ rows: firstRows(), lines: {} });
  },
};

function write(row: Souvenir): void {
  if (row.id === IDS.killed) window.localStorage.setItem(KILLED_KEY, row.body ?? "");
  put({ rows: { ...state.rows, [row.id]: row }, saves: state.saves + 1 });
}

export const trialBackend: DirectEditBackend = {
  ownUndo: true,
  unfinished: getUnfinishedTexts,
  edits: () =>
    Promise.resolve({
      async apply(edit) {
        if (edit.owner.kind !== "souvenir") return null;
        const { owner, change } = edit as Extract<typeof edit, { owner: { kind: "souvenir" } }>;
        const current = state.rows[owner.id];
        const patch = change(current) as Partial<Souvenir>;
        const before = Object.fromEntries(
          Object.keys(patch).map((key) => [key, current[key as keyof Souvenir]]),
        );
        write({ ...current, ...patch });
        return { before, undo: [{ kind: "fields", owner, values: before }] };
      },
      async undo(plan) {
        for (const step of plan)
          if (step.kind === "fields")
            write({ ...state.rows[step.owner.id], ...(step.values as Partial<Souvenir>) });
      },
    }),
};
