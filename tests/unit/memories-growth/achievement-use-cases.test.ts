import { describe, expect, it } from "vitest";

import {
  AchievementError,
  createAchievementUseCases,
  type AchievementUseCasesDeps,
  type ManualAchievementPatch,
} from "@/application/memories-growth/achievement-use-cases";
import type { AchievementStore } from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import { compareHlc } from "@/domain/clock";
import { MAX_LINKS } from "@/domain/memories-growth-shared";
import type { SouvenirLink } from "@/domain/souvenir";
import { t } from "@/i18n";
import { updateStoredRow } from "../../helpers/memory-synced-store";
import { buildAchievement } from "./fixtures";

/** 2026-11-11 at 23:30 UTC is already 2026-11-12 in Europe/Paris. */
const NOW = Date.parse("2026-11-11T23:30:00Z");
const PARIS_TODAY = "2026-11-12";

const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const ROW_ID = "d9999999-0000-4000-8000-000000000001";
const SHOPPING_ID = "33333333-2222-4333-8444-555555555555";
const book: SouvenirLink = { kind: "item", id: BOOK_ID };

function memoryMeta() {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => data.get(key) as never,
    set: async (key: string, value: unknown) => {
      data.set(key, value);
    },
  };
}

function memoryStore(initial: Achievement[] = []): AchievementStore & {
  rows: Map<string, Achievement>;
  notified: number;
} {
  const rows = new Map(initial.map((row) => [row.id, row]));
  const listeners = new Set<() => void>();
  const store = {
    rows,
    notified: 0,
    get: async (id: string) => rows.get(id),
    list: async (includeDeleted = false) =>
      [...rows.values()].filter((row) => includeDeleted || row.deletedAt === null),
    upsert: async (row: Achievement) => {
      rows.set(row.id, row);
      for (const listener of listeners) listener();
      return row;
    },
    update: async (id: string, change: (current: Achievement) => Achievement | null) =>
      updateStoredRow(rows, id, change, () => listeners.forEach((listener) => listener())),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    outbox: async () => [...rows.keys()],
    clearOutbox: async () => undefined,
  };
  store.subscribe(() => {
    store.notified += 1;
  });
  return store;
}

let nextId = 0;
const idGenerator = {
  newId: () => `aaaaaaaa-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
};

function setup(initial: Achievement[] = [], overrides: Partial<AchievementUseCasesDeps> = {}) {
  const achievements = memoryStore(initial);
  let clock = NOW;
  const useCases = createAchievementUseCases({
    achievements,
    meta: memoryMeta(),
    idGenerator,
    now: () => clock,
    linkTargets: {
      getItem: async (id) =>
        id === SHOPPING_ID
          ? { title: "Lait", type: "shopping", deletedAt: null }
          : id === BOOK_ID
            ? { title: "L'Anomalie", type: "book", deletedAt: null }
            : undefined,
    },
    ...overrides,
  });
  return {
    achievements,
    useCases,
    tick: (ms = 1_000) => {
      clock += ms;
    },
  };
}

async function expectCode(promise: Promise<unknown>, code: AchievementError["code"]) {
  await expect(promise).rejects.toBeInstanceOf(AchievementError);
  await expect(promise).rejects.toMatchObject({ code });
}

const auto = (overrides: Partial<Achievement> = {}) =>
  buildAchievement({
    id: `d0000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
    ...overrides,
  });

describe("achievement use cases: browse", () => {
  it("lists live réalisations newest first", async () => {
    const older = auto({ earnedOn: "2026-01-02", title: "Premier livre lu" });
    const newer = auto({ earnedOn: "2026-11-02", title: "10 livres lus" });
    const sameDayEarlier = auto({
      earnedOn: "2026-11-02",
      title: "Premier film vu",
      createdAt: "2026-10-01T10:00:00.000Z",
    });
    const deleted = auto({ deletedAt: "2026-11-03T10:00:00.000Z" });
    const { useCases } = setup([older, sameDayEarlier, deleted, newer]);
    expect((await useCases.listAchievements()).map((row) => row.title)).toEqual([
      "10 livres lus",
      "Premier film vu",
      "Premier livre lu",
    ]);
  });

  it("gets one, hiding deleted ones unless asked (undo window)", async () => {
    const deleted = auto({ deletedAt: "2026-11-03T10:00:00.000Z" });
    const { useCases } = setup([deleted]);
    expect(await useCases.getAchievement(deleted.id)).toBeUndefined();
    expect(await useCases.getAchievement(deleted.id, { includeDeleted: true })).toEqual(deleted);
    expect(await useCases.getAchievement("missing")).toBeUndefined();
  });

  it("knows today in Paris and notifies on changes", async () => {
    const { useCases, achievements } = setup();
    expect(useCases.today()).toBe(PARIS_TODAY);
    let calls = 0;
    const unsubscribe = useCases.subscribe(() => {
      calls += 1;
    });
    await useCases.createManualAchievement({ title: "Premier semi-marathon" });
    unsubscribe();
    await useCases.createManualAchievement({ title: "Permis de conduire" });
    expect(calls).toBe(1);
    expect(achievements.notified).toBe(2);
  });
});

describe("achievement use cases: manual réalisations", () => {
  it("creates one dated today by default, with trimmed text and stamped fields", async () => {
    const { useCases } = setup();
    const row = await useCases.createManualAchievement({
      title: "  Premier semi-marathon ",
      body: "  21 km sous la pluie.  ",
      links: [book, book],
    });
    expect(row).toMatchObject({
      origin: "manual",
      ruleId: null,
      ruleVersion: null,
      threshold: null,
      title: "Premier semi-marathon",
      earnedOn: PARIS_TODAY,
      body: "21 km sous la pluie.",
      links: [book],
      celebratedAt: null,
      createdAt: new Date(NOW).toISOString(),
      deletedAt: null,
    });
    expect(Object.keys(row.fieldsUpdatedAt).sort()).toEqual(
      ["body", "earnedOn", "links", "title"].sort(),
    );
  });

  it("validates title, date, text and links", async () => {
    const { useCases } = setup();
    await expectCode(useCases.createManualAchievement({ title: "  " }), "title_required");
    await expectCode(
      useCases.createManualAchievement({ title: "x".repeat(201) }),
      "title_too_long",
    );
    await expectCode(
      useCases.createManualAchievement({ title: "A", earnedOn: "2026-02-30" }),
      "invalid_date",
    );
    await expectCode(
      useCases.createManualAchievement({ title: "A", earnedOn: "2026-11-13" }),
      "future_date",
    );
    await expectCode(
      useCases.createManualAchievement({ title: "A", body: "x".repeat(5_001) }),
      "body_too_long",
    );
    await expectCode(
      useCases.createManualAchievement({
        title: "A",
        links: Array.from({ length: 21 }, (_, index) => ({
          kind: "plant" as const,
          id: `44444444-2222-4333-8444-${String(index).padStart(12, "0")}`,
        })),
      }),
      "too_many_links",
    );
    await expectCode(
      useCases.createManualAchievement({ title: "A", links: [{ kind: "item", id: SHOPPING_ID }] }),
      "invalid_link",
    );
    await expectCode(
      useCases.createManualAchievement({
        title: "A",
        links: [{ kind: "item", id: "not-a-uuid" }],
      }),
      "invalid_link",
    );
    expect((await useCases.createManualAchievement({ title: "A", body: "   " })).body).toBeNull();
  });

  it("edits only the fields that changed, each with a newer stamp", async () => {
    const { useCases, tick } = setup();
    const created = await useCases.createManualAchievement({
      title: "Premier semi-marathon",
      earnedOn: "2026-10-12",
    });
    tick();
    const edited = await useCases.updateManualAchievement(created.id, {
      title: "Premier semi-marathon",
      body: "Paris, 2 h 05.",
    });
    expect(edited.body).toBe("Paris, 2 h 05.");
    expect(edited.fieldsUpdatedAt.title).toBe(created.fieldsUpdatedAt.title);
    expect(compareHlc(edited.fieldsUpdatedAt.body!, created.fieldsUpdatedAt.body!)).toBe(1);
    expect(await useCases.updateManualAchievement(created.id, {})).toEqual(edited);
  });

  it("keeps auto réalisations read-only, and refuses unknown or deleted ones", async () => {
    const earned = auto();
    const gone = auto({ origin: "manual", ruleId: null, threshold: null, deletedAt: NOW_ISO() });
    const { useCases } = setup([earned, gone]);
    await expectCode(useCases.updateManualAchievement(earned.id, { title: "Autre" }), "read_only");
    await expectCode(useCases.updateManualAchievement(gone.id, { title: "Autre" }), "not_found");
    await expectCode(useCases.updateManualAchievement("missing", { title: "Autre" }), "not_found");
  });
});

describe("achievement use cases: edited on its page (028)", () => {
  const plant: SouvenirLink = { kind: "plant", id: "44444444-2222-4333-8444-555555555555" };
  const manual = (overrides: Partial<Achievement> = {}) =>
    auto({
      origin: "manual",
      ruleId: null,
      ruleVersion: null,
      threshold: null,
      title: "Premier semi-marathon",
      ...overrides,
    });

  it("hands the row as it is to the change, and returns the one it replaced", async () => {
    const { useCases, achievements } = setup([manual({ id: ROW_ID })]);
    const [, edit] = await Promise.all([
      useCases.updateManualAchievement(ROW_ID, { title: "Semi de Paris" }),
      useCases.editManualAchievement(ROW_ID, ({ links }) => ({ links: [...links, book] })),
    ]);
    expect(edit.before).toMatchObject({ title: "Semi de Paris", links: [] });
    expect(edit.after).toEqual(achievements.rows.get(ROW_ID));

    // A sync lands between the first read and the write: its text stays, its link too.
    const read = achievements.get;
    achievements.get = async (id) => {
      achievements.get = read;
      const row = await read(id);
      achievements.rows.set(id, { ...row!, body: "Ailleurs.", links: [plant] });
      return row;
    };
    const synced = await useCases.editManualAchievement(ROW_ID, ({ links }) => ({
      earnedOn: "2026-10-12",
      links: [...links, book],
    }));
    expect(synced.before).toMatchObject({ body: "Ailleurs.", links: [plant] });
    expect(synced.after).toMatchObject({
      body: "Ailleurs.",
      earnedOn: "2026-10-12",
      links: [plant, book],
    });
  });

  it("writes and stamps nothing when nothing changed", async () => {
    const meta = memoryMeta();
    const { useCases, achievements } = setup([], { meta });
    const created = await useCases.createManualAchievement({ title: "Permis", links: [book] });
    const clock = await meta.get("hlcState");
    const notified = achievements.notified;
    for (const patch of [{}, { title: " Permis " }, { body: "  ", links: [book, book] }]) {
      const { before, after } = await useCases.editManualAchievement(created.id, () => patch);
      expect(after).toBe(before);
    }
    expect(await meta.get("hlcState")).toBe(clock);
    expect(achievements.notified).toBe(notified);
  });

  it("refuses what the form refused, one Muni wrote and a deleted one included", async () => {
    const mine = manual();
    const gone = manual({ deletedAt: NOW_ISO() });
    const earned = auto();
    const { useCases, achievements } = setup([mine, gone, earned]);
    const edit = (id: string, patch: ManualAchievementPatch) =>
      useCases.editManualAchievement(id, () => patch);
    await expectCode(edit(mine.id, { title: " " }), "title_required");
    await expectCode(edit(mine.id, { earnedOn: "2026-11-13" }), "future_date");
    await expectCode(edit(mine.id, { body: "x".repeat(5_001) }), "body_too_long");
    await expectCode(edit(mine.id, { links: [{ kind: "item", id: SHOPPING_ID }] }), "invalid_link");
    await expectCode(edit(gone.id, { title: "Autre" }), "not_found");
    await expectCode(edit("missing", { title: "Autre" }), "not_found");
    await expectCode(edit(earned.id, { title: "Autre" }), "read_only");
    expect([...achievements.rows.values()]).toEqual([mine, gone, earned]);
  });

  it("keeps a link whose target can't be linked any more, and says the real limit", async () => {
    const old: SouvenirLink = { kind: "item", id: SHOPPING_ID };
    const mine = manual({ links: [old] });
    const { useCases } = setup([mine]);
    const { after } = await useCases.editManualAchievement(mine.id, ({ links }) => ({
      links: [...links, book],
    }));
    expect(after.links).toEqual([old, book]);
    expect(t("progression.achievement.error.tooManyLinks")).toContain(` ${MAX_LINKS} `);
  });
});

function NOW_ISO(): string {
  return new Date(NOW).toISOString();
}

describe("achievement use cases: delete, undo, celebrated", () => {
  it("soft-deletes any réalisation, auto included, and restores it for undo", async () => {
    const earned = auto();
    const { useCases, achievements } = setup([earned]);
    const deleted = await useCases.deleteAchievement(earned.id);
    expect(deleted.deletedAt).toBe(NOW_ISO());
    expect(deleted.fieldsUpdatedAt.deletedAt).toBeDefined();
    expect(await useCases.listAchievements()).toEqual([]);
    expect(await useCases.deleteAchievement(earned.id)).toEqual(deleted);

    const restored = await useCases.restoreAchievement(earned.id);
    expect(restored.deletedAt).toBeNull();
    expect(achievements.rows.get(earned.id)?.deletedAt).toBeNull();
    expect(await useCases.restoreAchievement(earned.id)).toEqual(restored);
    await expectCode(useCases.deleteAchievement("missing"), "not_found");
    await expectCode(useCases.restoreAchievement("missing"), "not_found");
  });

  it("marks a réalisation celebrated once, stamped so other devices learn it", async () => {
    const earned = auto();
    const { useCases, tick } = setup([earned]);
    const marked = await useCases.markCelebrated(earned.id);
    expect(marked?.celebratedAt).toBe(NOW_ISO());
    expect(marked?.fieldsUpdatedAt.celebratedAt).toBeDefined();
    tick();
    expect(await useCases.markCelebrated(earned.id)).toEqual(marked);
    expect(await useCases.markCelebrated("missing")).toBeUndefined();
  });
});
