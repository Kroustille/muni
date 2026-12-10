import type { FitnessSessionTemplateRepository } from "@/application/ports/fitness-session-template-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  fitnessSessionTemplateSchema,
  type FitnessSessionTemplate,
  type TemplateExercise,
} from "@/domain/fitness/session-template";
import { createFitnessHlc } from "./hlc";

export type FitnessSessionTemplateUseCasesDeps = {
  templates: FitnessSessionTemplateRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type FitnessSessionTemplateUseCases = {
  listTemplates(): Promise<FitnessSessionTemplate[]>;
  getTemplate(id: string): Promise<FitnessSessionTemplate | undefined>;
  createTemplate(input: {
    title: string;
    templateExercises?: TemplateExercise[];
  }): Promise<FitnessSessionTemplate>;
  updateTemplate(
    id: string,
    patch: { title?: string; templateExercises?: TemplateExercise[]; sortOrder?: number },
  ): Promise<FitnessSessionTemplate>;
  deleteTemplate(id: string): Promise<void>;
  restoreTemplate(id: string): Promise<FitnessSessionTemplate>;
  /**
   * Saves the séance library as edited (« Enregistrer », or leaving the page). A séance is
   * written under its draft id, so saving again never duplicates it, and only with the fields
   * changed since the library was opened (`loaded`). A blank title writes nothing and names the
   * séance; with `skipUntitled` the other séances are saved, and an untitled one already stored
   * keeps its title.
   */
  saveTemplateLibrary(
    drafts: TemplateDraft[],
    options: { loaded: TemplateDraft[]; skipUntitled?: boolean },
  ): Promise<SaveTemplateLibraryResult>;
};

/** A séance as the library editor holds it. */
export type TemplateDraft = {
  id: string;
  title: string;
  sortOrder: number;
  templateExercises: TemplateExercise[];
};

export type SaveTemplateLibraryResult =
  { ok: true; savedIds: string[] } | { ok: false; untitledIds: string[] };

const TITLE_MAX = 200;

export function isValidTemplateTitle(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length > 0 && trimmed.length <= TITLE_MAX;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createFitnessSessionTemplateUseCases(
  deps: FitnessSessionTemplateUseCasesDeps,
): FitnessSessionTemplateUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);

  async function patchTemplate(
    id: string,
    patch: { title?: string; templateExercises?: TemplateExercise[]; sortOrder?: number },
  ): Promise<FitnessSessionTemplate> {
    const current = await deps.templates.get(id);
    if (current === undefined) throw new Error("template not found");
    const stamp = await hlc.nextFieldStamp();
    const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
    const next: FitnessSessionTemplate = { ...current };
    if (patch.title !== undefined) {
      next.title = patch.title.trim();
      fieldsUpdatedAt.title = stamp;
    }
    if (patch.templateExercises !== undefined) {
      next.templateExercises = patch.templateExercises;
      fieldsUpdatedAt.templateExercises = stamp;
    }
    if (patch.sortOrder !== undefined) {
      next.sortOrder = patch.sortOrder;
      fieldsUpdatedAt.sortOrder = stamp;
    }
    next.fieldsUpdatedAt = fieldsUpdatedAt;
    return deps.templates.upsert(
      fitnessSessionTemplateSchema.parse(next) as FitnessSessionTemplate,
    );
  }

  async function createFromDraft(draft: TemplateDraft): Promise<void> {
    const stamp = await hlc.nextFieldStamp();
    await deps.templates.upsert(
      fitnessSessionTemplateSchema.parse({
        id: draft.id,
        title: draft.title.trim(),
        sortOrder: draft.sortOrder,
        templateExercises: draft.templateExercises,
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
      }) as FitnessSessionTemplate,
    );
  }

  return {
    listTemplates: () => deps.templates.list(),

    getTemplate: (id) => deps.templates.get(id),

    async createTemplate(input) {
      const stamp = await hlc.nextFieldStamp();
      const existing = await deps.templates.list();
      const template = fitnessSessionTemplateSchema.parse({
        id: deps.idGenerator.newId(),
        title: input.title.trim(),
        sortOrder: existing.length,
        templateExercises: input.templateExercises ?? [],
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
      }) as FitnessSessionTemplate;
      return deps.templates.upsert(template);
    },

    updateTemplate: (id, patch) => patchTemplate(id, patch),

    async saveTemplateLibrary(drafts, { loaded, skipUntitled = false }) {
      const untitledIds = drafts
        .filter((draft) => !isValidTemplateTitle(draft.title))
        .map((draft) => draft.id);
      if (untitledIds.length > 0 && !skipUntitled) return { ok: false, untitledIds };

      const loadedById = new Map(loaded.map((draft) => [draft.id, draft]));
      const savedIds: string[] = [];
      for (const draft of drafts) {
        const titled = isValidTemplateTitle(draft.title);
        const stored = await deps.templates.get(draft.id);
        if (stored === undefined) {
          if (!titled) continue;
          await createFromDraft(draft);
          savedIds.push(draft.id);
          continue;
        }
        if (stored.deletedAt !== null) continue; // deleted meanwhile: never brought back
        // A séance created by an earlier save of this library compares with what was stored.
        const base = loadedById.get(draft.id) ?? stored;
        const patch: Parameters<typeof patchTemplate>[1] = {};
        if (titled && draft.title.trim() !== base.title.trim()) patch.title = draft.title;
        if (!sameJson(draft.templateExercises, base.templateExercises)) {
          patch.templateExercises = draft.templateExercises;
        }
        if (draft.sortOrder !== base.sortOrder) patch.sortOrder = draft.sortOrder;
        if (Object.keys(patch).length === 0) continue;
        await patchTemplate(draft.id, patch);
        savedIds.push(draft.id);
      }
      return { ok: true, savedIds };
    },

    async deleteTemplate(id) {
      const current = await deps.templates.get(id);
      if (current === undefined) return;
      const stamp = await hlc.nextFieldStamp();
      await deps.templates.upsert({
        ...current,
        deletedAt: new Date(deps.now()).toISOString(),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
    },

    async restoreTemplate(id) {
      const current = await deps.templates.get(id);
      if (current === undefined) throw new Error("template not found");
      const stamp = await hlc.nextFieldStamp();
      return deps.templates.upsert(
        fitnessSessionTemplateSchema.parse({
          ...current,
          deletedAt: null,
          fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
        }) as FitnessSessionTemplate,
      );
    },
  };
}
