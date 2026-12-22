import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import type { ItemRepository, MetaStore } from "@/application/ports/item-repository";
import { advanceClockPast } from "@/application/sync/advance-clock";
import { wireClientCodeProjects } from "@/composition/client-code-projects";
import { wireClientFitnessSync } from "@/composition/client-fitness-sync";
import { wireClientMemoriesGrowthSync } from "@/composition/client-memories-growth-sync";
import { wireClientMusicPracticeSync } from "@/composition/client-music-practice-sync";
import { wireClientPeoplePlaces } from "@/composition/client-people-places";
import { wireClientPlantsGardenSync } from "@/composition/client-plants-garden-sync";
import { compareHlc, parseHlc } from "@/domain/clock";
import { mergeCodeProject } from "@/domain/code-project";
import { mergeDjSet } from "@/domain/dj-set";
import { mergeFitnessSessionTemplate } from "@/domain/fitness/session-template";
import { mergePerson } from "@/domain/person";
import { mergePlant } from "@/domain/plant";
import { mergeSouvenir } from "@/domain/souvenir";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/**
 * Two devices of one person whose clocks disagree: B is 40 s ahead. Once A has received B's text,
 * what the person types over it on A is later, whatever A's own time says. Every group is wired
 * as the app wires it (`wireClient…`), with one IndexedDB per device.
 */

const NOW = Date.parse("2026-12-22T08:00:00.000Z");
const AHEAD_MS = 40_000;
let wallMs = NOW;

beforeEach(() => {
  wallMs = NOW;
  vi.spyOn(Date, "now").mockImplementation(() => wallMs);
});
afterEach(() => vi.restoreAllMocks());

type Wire = { id: string; fields_updated_at: Record<string, string> };
type Merge = (stored: Wire, sent: Wire) => Wire;

/** `/api/sync/<group>/*` in memory: merges with the domain's own rule, pulls everything. */
function server(tables: readonly string[], editedTable: string, merge: Merge) {
  const rows = new Map<string, Wire>();
  const state = { pullsAnswerNothing: false };
  const page = (edited: Wire[]) => ({
    ...Object.fromEntries(tables.map((table) => [table, [] as Wire[]])),
    [editedTable]: edited,
    cursor: "",
    hasMore: false,
  });
  const answer: typeof fetch = async (input, init) => {
    if (!new URL(String(input)).pathname.endsWith("/push")) {
      return Response.json(page(state.pullsAnswerNothing ? [] : [...rows.values()]));
    }
    const sent = (JSON.parse(String(init?.body)) as Record<string, Wire[]>)[editedTable] ?? [];
    for (const row of sent) {
      const stored = rows.get(row.id);
      rows.set(row.id, stored === undefined ? row : merge(stored, row));
    }
    return Response.json(page(sent.map((row) => rows.get(row.id)!)));
  };
  return { fetch: answer, state };
}

type Wiring = {
  db: Awaited<ReturnType<typeof openMuniDb>>;
  items: ItemRepository;
  pullLimit: number;
  onLocalWrite: () => void;
  idGenerator: { newId: () => string };
  now: () => number;
  fetch: typeof fetch;
  baseUrl: string;
};

type Device = {
  run(): Promise<unknown>;
  create(text: string): Promise<{ id: string }>;
  edit(id: string, text: string): Promise<unknown>;
  read(id: string): Promise<string | undefined>;
};

type Group = {
  name: string;
  tables: readonly string[];
  editedTable: string;
  merge: unknown;
  wire(deps: Wiring): Device;
};

const never = () => {
  throw new Error("not used by these tests");
};

const GROUPS: Group[] = [
  {
    name: "memories-growth",
    tables: ["souvenirs", "goals", "goalCheckins", "achievements"],
    editedTable: "souvenirs",
    merge: mergeSouvenir,
    wire(deps) {
      const { memoriesGrowthEngine, souvenirUseCases } = wireClientMemoriesGrowthSync({
        ...deps,
        linkTargets: {} as never,
      });
      return {
        run: () => memoriesGrowthEngine.run(),
        create: (title) => souvenirUseCases.createSouvenir({ title, occurredOn: "2026-12-20" }),
        edit: (id, title) => souvenirUseCases.updateSouvenir(id, { title }),
        read: async (id) => (await souvenirUseCases.getSouvenir(id))?.title,
      };
    },
  },
  {
    name: "fitness",
    tables: ["sessionTemplates", "scheduledSessions", "workoutLogs", "skipRecords", "settings"],
    editedTable: "sessionTemplates",
    merge: mergeFitnessSessionTemplate,
    wire(deps) {
      const { fitnessEngine, sessionTemplateUseCases } = wireClientFitnessSync(deps);
      return {
        run: () => fitnessEngine.run(),
        create: (title) => sessionTemplateUseCases.createTemplate({ title }),
        edit: (id, title) => sessionTemplateUseCases.updateTemplate(id, { title }),
        read: async (id) => (await sessionTemplateUseCases.getTemplate(id))?.title,
      };
    },
  },
  {
    name: "music-practice",
    tables: [
      "compositions",
      "djSets",
      "instruments",
      "exercises",
      "plans",
      "logs",
      "learningPieces",
      "compositionSessions",
    ],
    editedTable: "djSets",
    merge: mergeDjSet,
    wire(deps) {
      const { musicPracticeEngine, djSetUseCases } = wireClientMusicPracticeSync(deps);
      return {
        run: () => musicPracticeEngine.run(),
        create: (title) => djSetUseCases.createDjSet({ title }),
        edit: (id, notes) => djSetUseCases.updateDjSet(id, { notes }),
        read: async (id) => (await djSetUseCases.getDjSet(id))?.notes ?? undefined,
      };
    },
  },
  {
    name: "plants-garden",
    tables: ["plants", "careEvents", "careProfiles", "cultures", "milestones"],
    editedTable: "plants",
    merge: mergePlant,
    wire(deps) {
      const { plantsGardenEngine, plantUseCases } = wireClientPlantsGardenSync(deps);
      return {
        run: () => plantsGardenEngine.run(),
        create: (title) => plantUseCases.createPlant({ title }),
        edit: (id, title) => plantUseCases.updatePlant(id, { title }),
        read: async (id) => (await plantUseCases.getPlant(id))?.title,
      };
    },
  },
  {
    name: "code-projects",
    tables: ["projects", "progress"],
    editedTable: "projects",
    merge: mergeCodeProject,
    wire(deps) {
      const { codeProjectsEngine, codeProjectUseCases } = wireClientCodeProjects(deps);
      return {
        run: () => codeProjectsEngine.run(),
        create: (name) => codeProjectUseCases.createProject({ name }),
        edit: (id, name) => codeProjectUseCases.updateProject(id, { name }),
        read: async (id) => (await codeProjectUseCases.getProject(id))?.name,
      };
    },
  },
  {
    name: "people-places",
    tables: ["persons", "places"],
    editedTable: "persons",
    merge: mergePerson,
    wire(deps) {
      const { peoplePlacesEngine, peoplePlacesUseCases, peoplePlacesStores } =
        wireClientPeoplePlaces({
          ...deps,
          itemUseCases: never,
          souvenirLinks: never,
          reconcileItems: () => ({}) as never,
          souvenirs: {} as never,
          achievements: {} as never,
          scheduleSync: () => undefined,
        });
      return {
        run: () => peoplePlacesEngine.run(),
        create: (name) => peoplePlacesUseCases.people.create({ name }),
        edit: (id, name) => peoplePlacesUseCases.people.rename(id, name),
        read: async (id) => (await peoplePlacesStores.persons.get(id))?.name,
      };
    },
  },
];

let counter = 0;

/** One device: its own IndexedDB, and a clock `offsetMs` away from the right time. */
async function device(group: Group, fetchFn: typeof fetch, offsetMs: number) {
  const name = `muni-clock-${group.name}-${counter++}`;
  const db = await openMuniDb(name);
  const items = createIndexedDbItemRepository(db);
  await items.meta.set("deviceId", name);
  const wired = group.wire({
    db,
    items,
    pullLimit: 50,
    onLocalWrite: () => undefined,
    idGenerator: { newId: () => crypto.randomUUID() },
    now: () => Date.now(),
    fetch: fetchFn,
    baseUrl: "http://muni.test",
  });
  /** One second passes, then `action` runs under this device's idea of the time. */
  const here = async <T>(action: () => Promise<T>): Promise<T> => {
    const right = wallMs + 1_000;
    wallMs = right + offsetMs;
    try {
      return await action();
    } finally {
      wallMs = right;
    }
  };
  return {
    meta: items.meta,
    sync: () => here(() => wired.run()),
    create: (text: string) => here(() => wired.create(text)),
    edit: (id: string, text: string) => here(() => wired.edit(id, text)),
    read: (id: string) => wired.read(id),
  };
}

async function twoDevices(group: Group) {
  const shared = server(group.tables, group.editedTable, group.merge as Merge);
  return {
    shared,
    a: await device(group, shared.fetch, 0),
    b: await device(group, shared.fetch, AHEAD_MS),
  };
}

describe.each(GROUPS)("$name: device B's clock is 40 s ahead", (group) => {
  it("keeps what A types over a text it pulled from B", async () => {
    const { a, b } = await twoDevices(group);
    const { id } = await b.create("Créé sur B");
    await b.edit(id, "Écrit sur B");
    await b.sync();
    await a.sync();
    expect(await a.read(id)).toBe("Écrit sur B");

    await a.edit(id, "Corrigé sur A");
    await a.sync();
    await b.sync();

    expect(await a.read(id)).toBe("Corrigé sur A");
    expect(await b.read(id)).toBe("Corrigé sur A");
  });

  it("keeps what A types over a text that came with a push answer", async () => {
    const { shared, a, b } = await twoDevices(group);
    const { id } = await a.create("Créé sur A");
    await a.sync();
    await b.sync();
    await b.edit(id, "Écrit sur B");
    await b.sync();
    shared.state.pullsAnswerNothing = true;
    await a.edit(id, "Écrit sur A, plus tôt");
    await a.sync();
    expect(await a.read(id)).toBe("Écrit sur B");

    await a.edit(id, "Corrigé sur A");
    await a.sync();
    expect(await a.read(id)).toBe("Corrigé sur A");
  });

  it("writes nothing to the clock when the same rows come again", async () => {
    const { a, b } = await twoDevices(group);
    const { id } = await b.create("Créé sur B");
    await b.edit(id, "Écrit sur B");
    await b.sync();
    await a.sync();
    const clock = await a.meta.get("hlcState");
    expect(clock).toBeDefined();

    const set = vi.spyOn(a.meta, "set");
    await a.sync();
    expect(set.mock.calls.filter(([key]) => key === "hlcState")).toEqual([]);
    expect(await a.meta.get("hlcState")).toBe(clock);
  });
});

describe("advanceClockPast", () => {
  const rows = (...stamps: string[]) => ({
    rows: stamps.map((stamp, n) => ({ id: `r${n}`, fields_updated_at: { title: stamp } })),
  });

  it("moves to the latest stamp of every table of the page", async () => {
    const { meta } = new InMemoryItemRepository();
    await meta.set("hlcState", `${NOW}-0-device-a`);
    await advanceClockPast(meta, {
      ...rows(`${NOW + 2_000}-0-device-b`, `${NOW + 1_000}-9-device-b`),
      other: rows(`${NOW + 2_000}-4-device-c`).rows,
      cursor: "2026-12-22T08:00:00.000Z",
      hasMore: false,
    });
    expect(await meta.get("hlcState")).toBe(`${NOW + 2_000}-4-device-c`);
  });

  it("never moves back, and neither reads nor writes for an empty page", async () => {
    const { meta } = new InMemoryItemRepository();
    const ahead = `${NOW + 5_000}-3-device-a`;
    await meta.set("hlcState", ahead);
    const spied = { get: vi.fn(meta.get), set: vi.fn(meta.set) };
    const advance = (page: object) => advanceClockPast(spied as MetaStore, page);

    await advance({ rows: [], cursor: "" });
    expect(spied.get).not.toHaveBeenCalled();
    await advance(rows(`${NOW}-0-device-b`, ahead));
    expect(spied.set).not.toHaveBeenCalled();
    expect(await meta.get("hlcState")).toBe(ahead);
  });

  it("keeps the later clock when two groups advance it at once", async () => {
    const { meta } = createIndexedDbItemRepository(await openMuniDb(`muni-advance-${counter++}`));
    const later = `${NOW + 40_000}-0-device-b`;
    await Promise.all([
      advanceClockPast(meta, rows(later)),
      advanceClockPast(meta, rows(`${NOW + 1_000}-0-device-c`)),
    ]);
    expect(await meta.get("hlcState")).toBe(later);
  });

  it("replaces an unreadable stored clock instead of stopping every pull", async () => {
    const { meta } = createIndexedDbItemRepository(await openMuniDb(`muni-advance-${counter++}`));
    await meta.set("hlcState", "broken");
    await advanceClockPast(meta, rows(`${NOW}-1-device-b`));
    expect(await meta.get("hlcState")).toBe(`${NOW}-1-device-b`);
  });

  it("skips a malformed stamp: one bad row never stops the pull", async () => {
    const { meta } = new InMemoryItemRepository();
    await advanceClockPast(meta, rows("not a stamp", `${NOW}-1-device-b`, ""));
    expect(await meta.get("hlcState")).toBe(`${NOW}-1-device-b`);
  });

  it("follows a clock a year ahead, as items do (`receiveHlc`): edits here still win", async () => {
    const [memories] = GROUPS;
    const shared = server(memories!.tables, memories!.editedTable, memories!.merge as Merge);
    const a = await device(memories!, shared.fetch, 0);
    const b = await device(memories!, shared.fetch, 365 * 86_400_000);
    const { id } = await b.create("Écrit sur B");
    await b.sync();
    await a.sync();
    const pulled = (await a.meta.get("hlcState"))!;

    await a.edit(id, "Corrigé sur A");
    await a.sync();

    expect(await a.read(id)).toBe("Corrigé sur A");
    const clock = (await a.meta.get("hlcState"))!;
    expect(compareHlc(clock, pulled)).toBeGreaterThan(0);
    // The time stays the one received: only the counter moves on.
    expect(parseHlc(clock).wallMs).toBe(parseHlc(pulled).wallMs);
  });
});
