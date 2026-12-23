import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBrowserUnfinishedTextStore } from "@/adapters/browser/unfinished-text-store";
import { createDirectEdits, type DirectEdits } from "@/application/direct-edit/direct-edits";
import { recoverUnfinishedTexts } from "@/application/direct-edit/recover-unfinished";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import {
  createTextSession,
  type LeaveOutcome,
  type TextSession,
} from "@/application/direct-edit/text-session";
import {
  EditTargetGoneError,
  type FieldEdit,
  type FieldRef,
  type UndoPlan,
} from "@/application/direct-edit/types";
import {
  createUnfinishedTexts,
  type UnfinishedTexts,
} from "@/application/direct-edit/unfinished-texts";
import { createSouvenirUseCases } from "@/application/memories-growth/souvenir-use-cases";
import type {
  MemoriesGrowthPayload,
  MemoriesGrowthRemoteStore,
  SouvenirStore,
} from "@/application/ports/memories-growth-repositories";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { createMemoriesGrowthSyncEngine } from "@/application/sync/memories-growth-sync-engine";
import type { Achievement } from "@/domain/achievement";
import { compareHlc } from "@/domain/clock";
import type { Goal, GoalCheckin } from "@/domain/goal";
import { mergeSouvenir, type Souvenir, type SouvenirWire } from "@/domain/souvenir";

import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildSouvenir } from "../memories-growth/fixtures";
import { randomInt, randomPick, seededRandom } from "../shopping/seeded-random";

/**
 * SC-004 (028 T2813): « 0 lost words ». Two devices with two tabs each, the real souvenir use
 * cases, text session, copies, recovery and merge, over in-memory stores. They type, leave, go to
 * the background, undo, sync, delete, are killed (in the middle of a save too) and reopen.
 *
 * After every step, each text typed is in its open field, in a copy on the device, or was written
 * in its field; only « Annuler », « Rétablir », « Oublier » or erasing it gives it up. A failure is
 * shrunk to the shortest sequence that still fails.
 *
 * The second device's clock is right, an hour ahead or an hour behind. Whatever it says, a text
 * that replaces one the device had received is stamped later than it, so no sync brings the
 * replaced one back. Of two texts saved at the same moment, the later stamp wins.
 */

const RUNS = 5_000;
const STEPS = 45;
const START = Date.parse("2026-12-22T10:00:00.000Z");
const HOUR_MS = 3_600_000;
/** How far the second device's clock is from the right time: longer than a whole run. */
const CLOCK_OFFSETS_MS = [0, HOUR_MS, -HOUR_MS] as const;
const SOUVENIR = buildSouvenir({ title: "Dîner", body: "Il pleuvait" });
const FIELDS = ["title", "body"] as const;
type Field = (typeof FIELDS)[number];

const KINDS = [
  ...(["type", "type", "type", "type", "type", "type", "type", "type"] as const),
  ...(["touch", "touch", "touch", "leave", "leave", "leave", "goAway", "background"] as const),
  ...(["undo", "undo", "sync", "sync", "sync", "kill", "killInBackground", "launch"] as const),
  ...([
    "launch",
    "revert",
    "delete",
    "restore",
    "resume",
    "resume",
    "forgetWords",
    "wait",
  ] as const),
];
type Step = {
  kind: (typeof KINDS)[number];
  device: 0 | 1;
  tab: 0 | 1;
  choice: number;
  /** Turns of the event loop before the next step: few leave a save unfinished. */
  turns: number;
  after: number;
};

function randomSteps(seed: number): Step[] {
  const random = seededRandom(seed);
  return Array.from({ length: STEPS }, () => ({
    kind: randomPick(random, KINDS),
    device: randomInt(random, 0, 1) as 0 | 1,
    tab: (random() < 0.8 ? 0 : 1) as 0 | 1,
    choice: randomInt(random, 0, 999),
    turns: randomPick(random, [0, 1, 2, 3, 5, 8, 200, 200, 200, 200]),
    after: randomPick(random, [5, 60, 200, 700, 5_000, 70_000]),
  }));
}

async function turns(count: number): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) await Promise.resolve();
}

/** As the field stores it, written here apart from the code under test. */
const asStored = (field: Field, text: string): string =>
  (field === "title" ? text.split(/[\r\n]+/).join(" ") : text).trim();

type Opened = {
  field: Field;
  session: TextSession;
  /** What was typed and when, since the opening; `back`: « Rétablir », no words to keep. */
  typed: { text: string; at: number; back?: boolean }[];
  /** The stored text shown before the first key. */
  shown: string;
  resumed: boolean;
};
/** A text typed and not given up; `anyOf` after a sudden kill, which may lose half a second. */
type Owed = { field: Field; anyOf: string[]; by: Opened | null };

type Page = {
  id: string;
  alive: boolean;
  /** In the background for good: nobody types there any more. */
  hidden: boolean;
  unfinished: UnfinishedTexts;
  edits: DirectEdits;
  open: Opened | null;
  toast: { undo: UndoPlan; field: Field } | null;
  offered: UnfinishedText[];
};

class Device {
  readonly store = memorySyncedStore<Souvenir>();
  readonly meta = new Map<string, unknown>();
  readonly storage = new Map<string, string>();
  readonly held = new Set<string>();
  readonly pages: (Page | null)[] = [null, null];
  /** Every text a write from this device's own pages put in a field. */
  readonly written = new Set<string>();
  owed: Owed[] = [];
  private pageCount = 0;
  private readonly engine;
  private readonly metaStore = {
    get: async (key: string) => this.meta.get(key) as never,
    set: async (key: string, value: unknown) => {
      const stored = this.meta.get(key);
      // As the IndexedDB adapter (023): the clock never moves back.
      if (key === "hlcState" && typeof stored === "string") {
        if (compareHlc(value as string, stored) <= 0) return;
      }
      this.meta.set(key, value);
    },
  };

  constructor(
    readonly name: string,
    readonly canTellTabs: boolean,
    remote: MemoriesGrowthRemoteStore,
    private readonly clockOffsetMs: number,
    private readonly report: (problem: string) => void,
  ) {
    this.meta.set("deviceId", name);
    this.store.rows.set(SOUVENIR.id, structuredClone(SOUVENIR));
    this.engine = createMemoriesGrowthSyncEngine({
      meta: this.metaStore,
      remote,
      stores: {
        souvenirs: this.store,
        goals: memorySyncedStore<Goal>(),
        goalCheckins: memorySyncedStore<GoalCheckin>(),
        achievements: memorySyncedStore<Achievement>(),
      },
      pullLimit: 100,
      sleep: async () => undefined,
    });
  }

  stored(field: Field): string {
    return this.store.rows.get(SOUVENIR.id)![field] ?? "";
  }

  get deleted(): boolean {
    return this.store.rows.get(SOUVENIR.id)!.deletedAt !== null;
  }

  sync = () => this.engine.run();

  private storageLike() {
    const { storage } = this;
    return {
      get length() {
        return storage.size;
      },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    };
  }

  /** A page; once killed, nothing it was doing goes on, as when iOS takes the app away. */
  launch(): Page {
    this.pageCount += 1;
    const page = { id: `${this.name}-${this.pageCount}`, alive: true, hidden: false } as Page;
    const { store, held } = this;
    const alive = async <T>(task: () => Promise<T>): Promise<T> => {
      await turns(1);
      if (!page.alive) return new Promise<never>(() => undefined);
      const result = await task();
      return page.alive ? result : new Promise<never>(() => undefined);
    };
    /** The stamps of the row as a save last read it, before it drew its own stamp. */
    let read: Readonly<Record<string, string>> = {};
    const pageStore: SouvenirStore = {
      ...store,
      get: (id) =>
        alive(async () => {
          const row = await store.get(id);
          read = row?.fieldsUpdatedAt ?? {};
          return row;
        }),
      list: () => alive(() => store.list()),
      upsert: (row, options) => alive(() => store.upsert(row, options)),
      update: (id, change) =>
        alive(async () => {
          const write = await store.update(id, change);
          for (const field of FIELDS) {
            if (write && write.after[field] !== write.before[field]) {
              this.written.add(`${field}:${write.after[field] ?? ""}`);
              const replaced = write.before.fieldsUpdatedAt[field];
              const stamp = write.after.fieldsUpdatedAt[field]!;
              // A text that lands while the save is under way is a simultaneous edit: either wins.
              const wasThere = replaced !== undefined && replaced === read[field];
              if (wasThere && compareHlc(stamp, replaced) <= 0) {
                this.report(`« ${write.after[field]} » is stamped before the text it replaces`);
              }
            }
          }
          return write;
        }),
    };
    const souvenirs = createSouvenirUseCases({
      souvenirs: pageStore,
      meta: {
        get: (key) => alive(() => this.metaStore.get(key)),
        set: (key, value) => alive(() => this.metaStore.set(key, value)),
      },
      idGenerator: { newId: () => page.id },
      now: () => Date.now() + this.clockOffsetMs,
    });
    page.unfinished = createUnfinishedTexts({
      store: createBrowserUnfinishedTextStore(() => (page.alive ? this.storageLike() : null)),
      presence: {
        id: page.id,
        hold: () => void (page.alive && held.add(page.id)),
        release: () => void held.delete(page.id),
        open: async () => (this.canTellTabs ? new Set(held) : null),
      },
      now: () => Date.now() + this.clockOffsetMs,
    });
    const unused = {} as never;
    page.edits = createDirectEdits({
      items: unused,
      ideas: unused,
      bookQuotes: unused,
      movieQuotes: unused,
      projects: unused,
      projectDays: unused,
      cookbooks: unused,
      readingGoals: unused,
      people: unused,
      places: unused,
      goals: unused,
      achievements: unused,
      djSets: unused,
      learningPieces: unused,
      compositions: unused,
      sessions: unused,
      practiceExercises: unused,
      plants: unused,
      cultures: unused,
      sessionTemplates: unused,
      workouts: unused,
      souvenirs,
      removeIfUnused: async () => undefined,
      withoutCelebrations: (task) => task(),
    });
    page.open = null;
    page.toast = null;
    page.offered = [];
    return page;
  }

  /** The texts of `field` this device still has somewhere: a page's field, or a copy. */
  kept(field: Field): Set<string> {
    const copies = createBrowserUnfinishedTextStore(() => this.storageLike()).list();
    const texts = copies.flatMap((copy) => (copy.field === field ? [copy.text] : []));
    for (const page of this.pages) {
      if (page?.open?.field === field) texts.push(page.open.session.text);
    }
    return new Set(texts.map((text) => asStored(field, text)));
  }
}

function memoryServer(): MemoriesGrowthRemoteStore {
  const rows = new Map<string, SouvenirWire>();
  const empty = { goals: [], goalCheckins: [], achievements: [] };
  return {
    async push(body: MemoriesGrowthPayload) {
      const souvenirs = body.souvenirs.map((wire) => {
        const known = rows.get(wire.id);
        const merged = known === undefined ? wire : mergeSouvenir(known, wire);
        rows.set(wire.id, merged);
        return structuredClone(merged);
      });
      return { ...empty, souvenirs };
    },
    pull: async () => ({
      ...empty,
      souvenirs: structuredClone([...rows.values()]),
      cursor: "",
      hasMore: false,
    }),
  };
}

const OWNER = { kind: "souvenir" as const, id: SOUVENIR.id };
const refOf = (field: Field): FieldRef => ({ owner: OWNER, field });

const noCoverage = () => ({
  saved: 0,
  elsewhere: 0,
  kept: 0,
  gone: 0,
  recovered: 0,
  offered: 0,
  undone: 0,
  resumed: 0,
});
type Coverage = ReturnType<typeof noCoverage>;

/** Runs the steps; returns what went wrong, or null. */
async function play(steps: readonly Step[], seed: number, seen: Coverage): Promise<string | null> {
  vi.setSystemTime(START);
  const server = memoryServer();
  const problems: string[] = [];
  const report = (problem: string) => void problems.push(problem);
  const offsetMs = CLOCK_OFFSETS_MS[seed % CLOCK_OFFSETS_MS.length]!;
  const devices = [
    new Device("11111111-1111-4111-8111-111111111111", seed % 4 !== 0, server, 0, report),
    new Device("22222222-2222-4222-8222-222222222222", true, server, offsetMs, report),
  ] as const;
  let words = 0;

  function open(device: Device, page: Page, field: Field, resumed?: string): void {
    const shown = device.stored(field);
    const opened: Opened = {
      field,
      shown,
      typed: [],
      resumed: resumed !== undefined,
      session: createTextSession({
        ref: refOf(field),
        stored: shown,
        rules: TEXT_RULES.souvenir[field]!,
        resumed,
        unfinished: page.unfinished,
        save: (value) =>
          page.edits.apply({ owner: OWNER, change: () => ({ [field]: value }) } as FieldEdit),
      }),
    };
    page.open = opened;
    if (resumed !== undefined) {
      opened.typed.push({ text: resumed, at: Date.now() });
      device.owed.push({ field, anyOf: [asStored(field, resumed)], by: opened });
    }
  }

  /** `stays`: the page is still there, so a field refused stays open. */
  function leave(device: Device, page: Page, stays: boolean): void {
    const opened = page.open;
    if (opened === null) return;
    if (!stays) page.open = null;
    const handle = async (outcome: LeaveOutcome): Promise<void> => {
      if (outcome.kind === "kept") {
        seen[outcome.reason === "gone" ? "gone" : "kept"] += 1;
        if (outcome.reason === "failed") problems.push(`a save failed: ${outcome.error}`);
        return;
      }
      if (outcome.kind === "saved") {
        seen[outcome.elsewhere ? "elsewhere" : "saved"] += 1;
        page.toast = { undo: outcome.undo, field: opened.field };
        const [step] = outcome.undo;
        const back = step?.kind === "fields" ? (step.values[opened.field] ?? "") : null;
        // Without Web Locks, another tab may have saved the first words of a text still open.
        if (device.canTellTabs && !outcome.elsewhere && back !== opened.shown) {
          problems.push(`« Annuler » would bring back « ${back} », not « ${opened.shown} »`);
        }
      }
      if (page.open === opened) page.open = null;
      // The field folds: its component leaves too, for a last key pressed meanwhile.
      const last = await opened.session.leave();
      if (last !== outcome) await handle(last);
    };
    void opened.session
      .leave()
      .then(handle)
      .catch((error: unknown) => problems.push(`leaving threw: ${error}`));
  }

  /** `sudden`: no time for a last copy, up to half a second of typing may go. */
  function kill(device: Device, slot: number, sudden: boolean): void {
    const page = device.pages[slot];
    if (!page) return;
    const opened = page.open;
    page.alive = false;
    device.held.delete(page.id);
    device.pages[slot] = null;
    if (!sudden || opened === null) return;
    for (const owed of device.owed.filter((other) => other.by === opened)) {
      const before = opened.typed.findLastIndex(({ at }) => at <= Date.now() - 500);
      owed.anyOf = opened.typed
        .slice(Math.max(before, 0))
        .map(({ text, back }) => (back ? "" : asStored(opened.field, text)));
      if (before === -1 && !opened.resumed) owed.anyOf.push("");
    }
  }

  function type(device: Device, page: Page, choice: number): void {
    const opened = page.open;
    if (opened === null) return;
    words += 1;
    const word = `mot${words}`;
    const long = opened.field === "title" ? 201 : 10_001;
    const { text } = opened.session;
    const next = [
      `${text} ${word}`,
      `${text} ${word}`,
      `${text}\n${word}`,
      ` ${word} `,
      word.padEnd(long, "x"),
      choice % 2 === 0 ? "" : `${word} ${text}`,
    ][choice % 6]!;
    opened.session.type(next);
    opened.typed.push({ text: next, at: Date.now() });
    device.owed = device.owed.filter((owed) => owed.by !== opened);
    const stored = asStored(opened.field, next);
    if (stored !== "") device.owed.push({ field: opened.field, anyOf: [stored], by: opened });
  }

  async function launch(device: Device, slot: number): Promise<void> {
    if (device.pages[slot]) return;
    const page = device.launch();
    device.pages[slot] = page;
    const { saved, offered } = await recoverUnfinishedTexts(page);
    seen.recovered += saved.length;
    seen.offered += offered.length;
    page.offered = offered;
  }

  /** The words found again that this page may offer: their field is not open. */
  const offer = (page: Page, choice: number): UnfinishedText | undefined => {
    const shown = page.offered.filter((copy) => copy.field !== page.open?.field);
    return shown[choice % Math.max(shown.length, 1)];
  };

  async function run(step: Step): Promise<void> {
    const device = devices[step.device];
    const field = FIELDS[step.choice % 2]!;
    if (step.kind === "sync") return void (await device.sync());
    if (step.kind === "wait") return;
    if (step.kind === "launch") return launch(device, step.tab);
    const page = device.pages[step.tab];
    if (!page || page.hidden) return;
    switch (step.kind) {
      case "touch":
        if (page.open?.field === field || device.deleted) return;
        // Another field was open: it is left, and its component may be gone before the save ends.
        leave(device, page, false);
        return open(device, page, field);
      case "type":
        return type(device, page, step.choice);
      case "leave":
        return leave(device, page, true);
      case "goAway":
        leave(device, page, false);
        page.offered = await page.unfinished.leftovers();
        return;
      case "background":
        page.unfinished.flush();
        return page.open?.session.checkpoint();
      case "kill":
        return kill(device, step.tab, true);
      case "killInBackground":
        page.hidden = true;
        page.unfinished.flush();
        void page.open?.session.checkpoint();
        await turns(step.choice % 25);
        return device.pages[step.tab] === page ? kill(device, step.tab, false) : undefined;
      case "undo": {
        const { toast } = page;
        if (toast === null) return;
        page.toast = null;
        await page.edits.undo(toast.undo);
        seen.undone += 1;
        return;
      }
      case "revert":
        if (page.open === null) return;
        device.owed = device.owed.filter((owed) => owed.by !== page.open);
        page.open.session.revert();
        page.open.typed.push({ text: page.open.session.text, at: Date.now(), back: true });
        return;
      case "delete":
        if (!device.deleted && step.choice % 3 === 0) await page.edits.remove(OWNER);
        return;
      case "restore":
        return page.edits.undo([{ kind: "restore", owner: OWNER }]);
      case "resume":
      case "forgetWords": {
        const copy = offer(page, step.choice);
        if (copy === undefined || (step.kind === "resume" && device.deleted)) return;
        page.offered = page.offered.filter((other) => other !== copy);
        const text = asStored(copy.field as Field, copy.text);
        device.owed = device.owed.filter(
          (owed) => owed.field !== copy.field || !owed.anyOf.includes(text),
        );
        if (step.kind === "resume") {
          leave(device, page, false);
          open(device, page, copy.field as Field, copy.text);
          seen.resumed += 1;
        }
        return page.unfinished.drop(copy);
      }
    }
  }

  function lost(): string | null {
    for (const device of devices) {
      for (const { field, anyOf } of device.owed) {
        const isWritten = (text: string) => text === "" || device.written.has(`${field}:${text}`);
        if (anyOf.some(isWritten)) continue;
        const kept = device.kept(field);
        if (!anyOf.some((text) => kept.has(text))) {
          return `lost in ${field}: « ${anyOf.at(-1)!.slice(0, 80)} »`;
        }
      }
    }
    return problems[0] ?? null;
  }

  await launch(devices[0], 0);
  await launch(devices[1], 0);
  for (const step of steps) {
    void run(step).catch((error: unknown) => {
      // « Annuler » or « Supprimer » on a thing another gesture has just deleted.
      if (!(error instanceof EditTargetGoneError)) problems.push(String(error));
    });
    for (let turn = 0; turn <= step.turns; turn += 1) {
      await turns(1);
      const problem = turn < 40 ? lost() : null;
      if (problem !== null) return `${problem} (${step.kind})`;
    }
    for (const device of devices) {
      for (const page of device.pages) {
        const opened = page?.open;
        if (!opened) continue;
        const stored = device.stored(opened.field);
        opened.session.follow(stored);
        if (!opened.session.touched) opened.shown = stored;
        const { text } = opened.session;
        if (opened.session.touched && opened.typed.length > 0) {
          if (text !== opened.typed.at(-1)!.text) problems.push(`« ${text} » replaced the typing`);
        }
      }
    }
    vi.advanceTimersByTime(step.after);
    const problem = lost();
    if (problem !== null) return `${problem} (after ${step.kind})`;
  }

  // Everything is closed, then Muni opens again: what is not in its field is offered.
  for (const device of devices) {
    for (const slot of [0, 1]) {
      const page = device.pages[slot];
      if (!page) continue;
      leave(device, page, false);
      await turns(200);
      kill(device, slot, false);
    }
    vi.advanceTimersByTime(60_000);
    await launch(device, 0);
    const offered = new Set(
      device.pages[0]!.offered.map(
        (copy) => `${copy.field}:${asStored(copy.field as Field, copy.text)}`,
      ),
    );
    for (const { field, anyOf } of device.owed) {
      const found = anyOf.some(
        (text) =>
          text === "" ||
          text === device.stored(field) ||
          offered.has(`${field}:${text}`) ||
          device.written.has(`${field}:${text}`),
      );
      if (!found) return `not offered in ${field}: « ${anyOf.at(-1)!.slice(0, 80)} »`;
    }
  }
  // A sync still running would make these return at once.
  await turns(400);
  for (const device of [...devices, ...devices]) await device.sync();
  for (const field of FIELDS) {
    if (devices[0].stored(field) !== devices[1].stored(field)) return `${field} differs in the end`;
  }
  return problems[0] ?? null;
}

async function shrink(steps: Step[], seed: number): Promise<Step[]> {
  let shortest = steps;
  for (let index = shortest.length - 1; index >= 0; index -= 1) {
    const shorter = shortest.filter((_, other) => other !== index);
    if ((await play(shorter, seed, noCoverage())) !== null) shortest = shorter;
  }
  return shortest;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("no lost words (SC-004)", () => {
  it("keeps every text typed, whatever happens to it, on two devices", async () => {
    const seen = noCoverage();
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const steps = randomSteps(seed);
      const problem = await play(steps, seed, seen);
      if (problem === null) continue;
      const shortest = await shrink(steps, seed);
      const lines = shortest.map((step) => JSON.stringify(step)).join("\n");
      expect.fail(
        `seed ${seed}: ${problem}\nshortest: ${await play(shortest, seed, noCoverage())}\n${lines}`,
      );
    }
    // The runs do reach each way a text can go.
    for (const [way, times] of Object.entries(seen)) {
      expect(times, way).toBeGreaterThan(RUNS / 200);
    }
  }, 60_000);
});
