import { describe, expect, it } from "vitest";

import {
  createFitnessSessionTemplateUseCases,
  type TemplateDraft,
} from "@/application/fitness/session-template";
import { compareHlc } from "@/domain/clock";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";

function memoryTemplateRepo() {
  const store = new Map<string, FitnessSessionTemplate>();
  const writes: FitnessSessionTemplate[] = [];
  return {
    store,
    writes,
    get: (id: string) => Promise.resolve(store.get(id)),
    list: () => Promise.resolve([...store.values()].filter((t) => t.deletedAt === null)),
    upsert: async (template: FitnessSessionTemplate) => {
      store.set(template.id, template);
      writes.push(template);
      return template;
    },
    subscribe: () => () => undefined,
    outbox: () => Promise.resolve([]),
    clearOutbox: () => Promise.resolve(),
  };
}

const meta = {
  data: new Map<string, unknown>(),
  get: async (key: string) => meta.data.get(key) as never,
  set: async (key: string, value: unknown) => {
    meta.data.set(key, value);
  },
};

const ID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ID_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function setup() {
  const templates = memoryTemplateRepo();
  let clock = 1_000;
  const uc = createFitnessSessionTemplateUseCases({
    templates,
    meta,
    idGenerator: { newId: () => "11111111-2222-4333-8444-555555555555" },
    now: () => (clock += 1),
  });
  return { uc, templates };
}

const draft = (id: string, title: string, sortOrder = 0): TemplateDraft => ({
  id,
  title,
  sortOrder,
  templateExercises: [],
});

describe("fitness session template use cases", () => {
  it("creates template", async () => {
    const { uc } = setup();
    const template = await uc.createTemplate({ title: "Force" });
    expect(template.title).toBe("Force");
    expect(template.sortOrder).toBe(0);
  });
});

describe("saveTemplateLibrary (A2)", () => {
  it("writes nothing and names the séance whose title is blank", async () => {
    const { uc, templates } = setup();

    const result = await uc.saveTemplateLibrary(
      [draft(ID_A, "Haut du corps"), draft(ID_B, "   ", 1)],
      { loaded: [] },
    );

    expect(result).toEqual({ ok: false, untitledIds: [ID_B] });
    expect(templates.writes).toEqual([]);
  });

  it("never duplicates a séance when the same library is saved again", async () => {
    const { uc, templates } = setup();
    const drafts = [draft(ID_A, "Haut du corps"), draft(ID_B, "Bas du corps", 1)];

    await uc.saveTemplateLibrary(drafts, { loaded: [] });
    await uc.saveTemplateLibrary(drafts, { loaded: [] });

    const listed = await uc.listTemplates();
    expect(listed.map((t) => [t.id, t.title, t.sortOrder])).toEqual([
      [ID_A, "Haut du corps", 0],
      [ID_B, "Bas du corps", 1],
    ]);
    expect(templates.writes).toHaveLength(2);
  });

  it("writes only the fields changed since the library was opened", async () => {
    const { uc, templates } = setup();
    const opened = [draft(ID_A, "Push"), draft(ID_B, "Pull", 1)];
    await uc.saveTemplateLibrary(opened, { loaded: [] });
    const before = templates.store.get(ID_B)!;
    // Another device renamed « Push » meanwhile; here only « Pull » gets an exercise.
    await templates.upsert({
      ...templates.store.get(ID_A)!,
      title: "Push lourd",
      fieldsUpdatedAt: { ...templates.store.get(ID_A)!.fieldsUpdatedAt, title: "9999-0-other" },
    });
    templates.writes.length = 0;

    const result = await uc.saveTemplateLibrary(
      [opened[0]!, { ...opened[1]!, templateExercises: [{ exerciseId: "tractions" }] }],
      { loaded: opened },
    );

    expect(result.ok).toBe(true);
    expect(templates.writes.map((t) => t.id)).toEqual([ID_B]);
    const pull = templates.store.get(ID_B)!;
    expect(pull.templateExercises).toEqual([{ exerciseId: "tractions" }]);
    expect(pull.fieldsUpdatedAt.title).toBe(before.fieldsUpdatedAt.title);
    expect(
      compareHlc(
        pull.fieldsUpdatedAt.templateExercises!,
        before.fieldsUpdatedAt.templateExercises!,
      ),
    ).toBe(1);
    expect(templates.store.get(ID_A)!.title).toBe("Push lourd");
  });

  it("can save the valid séances alone: an untitled one keeps its stored title", async () => {
    const { uc, templates } = setup();
    const opened = [draft(ID_A, "Push")];
    await uc.saveTemplateLibrary(opened, { loaded: [] });

    const result = await uc.saveTemplateLibrary(
      [
        { ...draft(ID_A, " "), templateExercises: [{ exerciseId: "pompes" }] },
        draft(ID_B, "Jambes", 1),
        draft(ID_C, "", 2),
      ],
      { loaded: opened, skipUntitled: true },
    );

    expect(result).toEqual({ ok: true, savedIds: [ID_A, ID_B] });
    expect(templates.store.get(ID_A)).toMatchObject({
      title: "Push",
      templateExercises: [{ exerciseId: "pompes" }],
    });
    expect(templates.store.get(ID_B)?.title).toBe("Jambes");
    expect(templates.store.has(ID_C)).toBe(false);
  });

  it("never brings back a séance deleted meanwhile", async () => {
    const { uc, templates } = setup();
    const opened = [draft(ID_A, "Push")];
    await uc.saveTemplateLibrary(opened, { loaded: [] });
    await uc.deleteTemplate(ID_A);

    await uc.saveTemplateLibrary([draft(ID_A, "Push renommé")], { loaded: opened });

    expect(templates.store.get(ID_A)?.deletedAt).not.toBeNull();
    expect(templates.store.get(ID_A)?.title).toBe("Push");
  });
});
