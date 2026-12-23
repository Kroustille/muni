import { describe, expect, it } from "vitest";

import { createCodeProgressUseCases } from "@/application/code-projects/progress-use-cases";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import {
  readTyped,
  sameText,
  storedText,
  TEXT_RULES,
  textFingerprint,
  textRulesOf,
  type TextRules,
} from "@/application/direct-edit/text-rules";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import { dayNoteField, exerciseNames } from "@/domain/fitness/exercise-identity";
import type { OwnerKind } from "@/application/direct-edit/types";
import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import { createPracticeExerciseUseCases } from "@/application/music-practice/exercise";
import { createAchievementUseCases } from "@/application/memories-growth/achievement-use-cases";
import { createGoalUseCases } from "@/application/memories-growth/goal-use-cases";
import { createSouvenirUseCases } from "@/application/memories-growth/souvenir-use-cases";
import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import { createPeoplePlacesUseCases } from "@/application/people-places/people-places-use-cases";
import { newBookQuote } from "@/domain/book-quote";
import { newMovieQuote } from "@/domain/movie-quote";
import type { MusicComposition } from "@/domain/music-composition";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { workoutLog } from "../fitness/fixtures";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { memoryCodeProjectStores } from "../code-projects/fixtures";
import { buildSession } from "../music-practice/fixtures";
import { editWorld } from "./fixtures";

const title: TextRules = { required: true, max: 10, lines: "one" };
const story: TextRules = { required: false, max: 10, lines: "many" };

describe("readTyped", () => {
  it("trims, and keeps the words as typed", () => {
    expect(readTyped("  Léa  ", title)).toEqual({ kind: "ok", value: "Léa" });
    expect(readTyped("\n a\n\n b \n", story)).toEqual({ kind: "ok", value: "a\n\n b" });
  });

  it("reads a blank text as nothing, or as blank when it is required", () => {
    expect(readTyped(" \n ", story)).toEqual({ kind: "ok", value: null });
    expect(readTyped(" \n ", title)).toEqual({ kind: "blank" });
  });

  it("accepts the limit, spaces around it aside, and refuses one over without cutting", () => {
    expect(readTyped(` ${"a".repeat(10)} `, title)).toEqual({ kind: "ok", value: "a".repeat(10) });
    expect(readTyped("a".repeat(11), title)).toEqual({ kind: "too_long", max: 10 });
  });

  it("turns a line break into a space on one line, and keeps it in a long text", () => {
    expect(readTyped("un\r\ndeux", title)).toEqual({ kind: "ok", value: "un deux" });
    expect(readTyped("un\r\ndeux", story)).toEqual({ kind: "ok", value: "un\ndeux" });
  });
});

describe("the limits of the fields", () => {
  const ID = "a1111111-2222-4333-8444-555555555555";
  const OWNER = "b1111111-2222-4333-8444-555555555555";
  const createdAt = "2026-12-22T10:00:00.000Z";
  const now = () => Date.parse(createdAt);

  const projectUseCases = () => {
    const deps = {
      stores: memoryCodeProjectStores(),
      meta: new InMemoryItemRepository().meta,
      idGenerator: { newId: () => ID },
      now,
    };
    return {
      projects: createCodeProjectUseCases(deps),
      days: createCodeProgressUseCases(deps),
    };
  };
  const peoplePlaces = () =>
    createPeoplePlacesUseCases({
      stores: { persons: memorySyncedStore(), places: memorySyncedStore() },
      meta: new InMemoryItemRepository().meta,
      idGenerator: { newId: () => ID },
      now,
    });

  /** Saves `value` in a field through its use case (its schema for a quote). */
  const saves: Record<OwnerKind, (field: string, value: string) => Promise<unknown>> = {
    async souvenir(field, value) {
      const useCases = createSouvenirUseCases({
        souvenirs: memorySyncedStore(),
        meta: new InMemoryItemRepository().meta,
        idGenerator: { newId: () => ID },
        now,
      });
      return useCases.createSouvenir({ title: "Dîner", [field]: value });
    },
    async achievement(field, value) {
      const useCases = createAchievementUseCases({
        achievements: memorySyncedStore(),
        meta: new InMemoryItemRepository().meta,
        idGenerator: { newId: () => ID },
        now,
      });
      const { id } = await useCases.createManualAchievement({ title: "Permis" });
      return useCases.updateManualAchievement(id, { [field]: value });
    },
    async practice_exercise(field, value) {
      const useCases = createPracticeExerciseUseCases({
        exercises: memorySyncedStore(),
        meta: new InMemoryItemRepository().meta,
        idGenerator: { newId: () => ID },
        now,
      });
      const { id } = await useCases.createQuick({ title: "Arpèges" });
      return (await useCases.editExercise(id, () => ({ [field]: value }))).after;
    },
    async session_template(field, value) {
      const { sessionTemplates } = editWorld();
      const { id } = await sessionTemplates.createTemplate({ title: "Dos" });
      return (await sessionTemplates.editTemplate(id, () => ({ [field]: value }))).after;
    },
    async workout(field, value) {
      const { workouts, workoutStore } = editWorld();
      const row = workoutLog();
      workoutStore.rows.set(row.id, row);
      const stored =
        field === "dayNote" ? dayNoteField(exerciseNames(row.loggedExercises)[0]!) : field;
      const { after } = await workouts.editWorkout(row.id, () => ({ [stored]: value }));
      return { [field]: after[stored as keyof typeof after] };
    },
    async item(field, value) {
      const useCases = createItemUseCases({
        repository: new InMemoryItemRepository(),
        idGenerator: { newId: () => ID },
        now,
      });
      const item = ["artist", "album"].includes(field)
        ? await useCases.createItem("music_track", "Nightcall", { artist: "Kavinsky" })
        : await useCases.createItem("book", "La Peste");
      return useCases.updateItem(item.id, { [field]: value });
    },
    async idea(field, value) {
      const items = createItemUseCases({
        repository: new InMemoryItemRepository(),
        idGenerator: { newId: () => ID },
        now,
      });
      const { notes } = await createIdeaUseCases({ items }).createIdea({ text: value });
      return { [field]: notes };
    },
    async book_quote(field, value) {
      return newBookQuote({ id: ID, bookItemId: OWNER, text: "Mots", createdAt, [field]: value });
    },
    async movie_quote(field, value) {
      return newMovieQuote({ id: ID, movieItemId: OWNER, text: "Mots", createdAt, [field]: value });
    },
    person: (field, value) => peoplePlaces().people.create({ name: "Léa", [field]: value }),
    place: (field, value) => peoplePlaces().places.create({ name: "Lyon", [field]: value }),
    code_project: (field, value) => projectUseCases().projects.createProject({ name: value }),
    async code_progress(field, value) {
      const { projects, days } = projectUseCases();
      const { id } = await projects.createProject({ name: "Carnet" });
      const day = "2026-12-01";
      await days.recordProgress(id, day);
      return (await days.editDay(id, day, () => ({ [field]: value }))).after;
    },
    recipe_source: () => Promise.reject(new Error("typed in a sheet")),
    cookbook: () => Promise.reject(new Error("typed in a sheet")),
    reading_goal: () => Promise.reject(new Error("a number")),
    async composition(field, value) {
      const useCases = createMusicCompositionUseCases({
        compositions: memorySyncedStore<MusicComposition>(),
        meta: new InMemoryItemRepository().meta,
        idGenerator: { newId: () => ID },
        now,
      });
      await useCases.createComposition({ title: "Esquisse" });
      return (await useCases.editComposition(ID, () => ({ [field]: value }))).after;
    },
    async goal(field, value) {
      const useCases = createGoalUseCases({
        goals: memorySyncedStore(),
        checkins: memorySyncedStore(),
        souvenirs: memorySyncedStore(),
        domainEvents: { list: async () => [] },
        meta: new InMemoryItemRepository().meta,
        idGenerator: { newId: () => ID },
        now,
      });
      await useCases.createGoal({ title: "Lire", periodKind: "month", targetKind: "done" });
      return (await useCases.editGoal(ID, () => ({ [field]: value }))).after;
    },
    async dj_set(field, value) {
      const { djSets } = editWorld();
      const { id } = await djSets.createDjSet({ title: "Club" });
      return (await djSets.editDjSet(id, () => ({ [field]: value }))).after;
    },
    async learning_piece(field, value) {
      const { learningPieces } = editWorld();
      const { id } = await learningPieces.createPiece({ title: "Blackbird" });
      return (await learningPieces.editPiece(id, () => ({ [field]: value }))).after;
    },
    async plant(field, value) {
      const { plants } = editWorld();
      const { id } = await plants.createPlant({ title: "Ficus" });
      return (await plants.editPlant(id, () => ({ [field]: value }))).after;
    },
    async culture(field, value) {
      const { cultures } = editWorld();
      const { id } = await cultures.createCulture({ title: "Tomates" });
      return (await cultures.editCulture(id, () => ({ [field]: value }))).after;
    },
    async composition_session(field, value) {
      const { sessionStore, sessions } = editWorld();
      const session = buildSession("manual") as CompositionSession;
      sessionStore.rows.set(session.id, session);
      return (await sessions.editSession(session.id, () => ({ [field]: value }))).after;
    },
  };

  const fields = (Object.keys(TEXT_RULES) as OwnerKind[]).flatMap((kind) =>
    Object.entries(TEXT_RULES[kind]).map(([field, rules]) => ({ kind, field, rules })),
  );

  // The précision has a limit of its own, for what is typed (025 D10): older ones are longer.
  const ofUseCases = fields.filter(({ field }) => field !== "quantityNote");
  it.each(ofUseCases)(
    "$kind.$field is the limit of its use case",
    async ({ kind, field, rules }) => {
      const longest = "a".repeat(rules.max);
      await expect(saves[kind](field, longest)).resolves.toMatchObject({ [field]: longest });
      await expect(saves[kind](field, `${longest}a`)).rejects.toThrow();
      if (rules.required) await expect(saves[kind](field, "")).rejects.toThrow();
    },
  );

  it("has no rule for a field it does not know", () => {
    expect(textRulesOf("souvenir", "title")).toBe(TEXT_RULES.souvenir.title);
    expect(textRulesOf("souvenir", "mood")).toBeUndefined();
    expect(textRulesOf("item", "toString")).toBeUndefined();
  });
});

describe("comparing texts", () => {
  it("ignores the spaces around, and only them", () => {
    expect(sameText(" Léa ", "Léa", title)).toBe(true);
    expect(sameText("Léa", "Lea", title)).toBe(false);
    expect(sameText("a\r\nb", "a\nb", story)).toBe(true);
  });

  it("shows nothing stored as an empty text", () => {
    expect([null, undefined, 12, "a"].map(storedText)).toEqual(["", "", "12", "a"]);
  });

  it("gives the same fingerprint to the same text only", () => {
    const texts = ["", " ", "Lea", "Léa", "éLa", "a".repeat(10_000), `${"a".repeat(9_999)}b`];
    expect(new Set(texts.map(textFingerprint)).size).toBe(texts.length);
    expect(textFingerprint("Léa")).toBe(textFingerprint(["L", "é", "a"].join("")));
  });
});
