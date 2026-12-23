import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { achievementToWire, type Achievement } from "../../src/domain/achievement";
import { codeProgressToWire } from "../../src/domain/code-progress";
import { codeProjectToWire } from "../../src/domain/code-project";
import { fitnessWorkoutLogToWire, type LoggedExercise } from "../../src/domain/fitness/workout-log";
import { goalToWire, type Goal } from "../../src/domain/goal";
import { ideaTitleFromText } from "../../src/domain/ideas/idea-text";
import { itemToWire, type Item } from "../../src/domain/item";
import { ITEM_TEXT_MAX_LENGTH } from "../../src/domain/item-limits";
import { musicCompositionToWire } from "../../src/domain/music-composition";
import { personToWire, type Person } from "../../src/domain/person";
import { plantToWire } from "../../src/domain/plant";
import { practiceExerciseToWire } from "../../src/domain/practice-exercise";
import { souvenirToWire, type Souvenir } from "../../src/domain/souvenir";
import { PHONE, signInReady as signInOnce, t } from "./code-projects-helpers";
import {
  comeBack,
  killAndReopen,
  leaveField,
  openField,
  seedFullAchievement,
  seedFullBook,
  seedFullComposition,
  seedFullExercise,
  seedFullGoal,
  seedFullPlant,
  seedFullProject,
  seedFullRecipe,
  seedFullSouvenir,
  seedFullTrack,
  seedFullWorkout,
  seedIdea,
  seedPerson,
  sendToBackground,
  storedRow,
} from "./direct-edit-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 028 US4 (T2834, T2863), SC-004: no way out of a text being typed loses a word. Each test types
 * 300 characters after a souvenir's story, a book's impressions, a recipe's notes, a réalisation or an idea, key by key,
 * then leaves in one way. What the owner reads on the page and what the device stores are both checked, and « Annuler »
 * gives the exact text back.
 */
test.use(PHONE);

// Each test has its own account, and the whole file would last minutes in one worker.
test.describe.configure({ mode: "parallel" });

const signedIn = new WeakSet<BrowserContext>();
/** One account for a whole test. Leaves the tab on the app's origin, without the app in it. */
async function signInReady(page: Page): Promise<void> {
  if (!signedIn.has(page.context())) await signInOnce(page);
  signedIn.add(page.context());
  await page.goto("/icon.svg");
}

/** `round` in a new tab of the same device, so that the last one's toast doesn't follow it. */
async function inNewTab(page: Page, round: (tab: Page) => Promise<void>): Promise<void> {
  const tab = await page.context().newPage();
  await round(tab);
  for (const open of page.context().pages()) if (open !== page) await open.close();
}

const COPY_PREFIX = "muni.unfinished:";
/** 300 characters, without a space at the end: spaces around a text aren't kept. */
const WORDS = `${" Et puis on a marché jusqu'au phare, sans se presser.".repeat(6).slice(0, 299)}!`;
const OTHER = "Écrit sur l'ordinateur pendant ce temps.";

/** The long text of the page: a souvenir's story, a book's impressions, an idea, a person's word, a réflexion. */
const LONG_FIELDS = ["body", "notes", "text", "note", "reflection"];
const words = (page: Page) =>
  page.locator(
    [...LONG_FIELDS.map((field) => `[data-field=${field}]`), '[data-field^="dayNote:"]'].join(", "),
  );
const title = (page: Page) => page.locator("[data-field=title]");
/** The page has read the device: an idea has no title of its own, a person has a name. */
const shown = (page: Page) =>
  page.locator("[data-field=title], [data-field=text], [data-field=name]");
const input = (page: Page) => words(page).getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action").click();
const offer = (page: Page) => page.getByTestId("edit-found");

/** What another device changes. */
type Elsewhere = { text: string } | { deletedAt: string };
type Started = {
  id: string;
  path: string;
  before: string;
  /** What is typed after it, when 300 characters are more than it can hold. */
  added?: string;
  /** A page its links lead to. */
  person: { path: string; name: string };
  /** Another device writes it; this one receives it with its next sync. */
  writeElsewhere(change: Elsewhere): Promise<void>;
};
type Kept = {
  name: string;
  list: string;
  /** One entry of its page: gone, its own spec says how its words come back. */
  entry?: true;
  start(page: Page, text?: string): Promise<Started>;
};

/** Pushes the whole row, stamped now for what `change` holds, then lets this device sync. */
async function push(
  page: Page,
  route: string,
  row: (stamps: Record<string, string>) => unknown,
  field: string,
  change: Elsewhere,
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const response = await page.request.post(route, {
    headers: { origin: new URL(page.url()).origin },
    data: row({ ["text" in change ? field : "deleted_at"]: stamp }),
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

const SOUVENIR: Kept = {
  name: "a souvenir",
  list: "/souvenirs/liste",
  async start(page, text) {
    await signInReady(page);
    const { souvenir, person } = await seedFullSouvenir(page, text ? { body: text } : {});
    return {
      id: souvenir.id,
      path: `/souvenirs/${souvenir.id}`,
      before: souvenir.body ?? "",
      person: { path: `/people/${person.id}`, name: person.name },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/memories-growth/push",
          (fields_updated_at) => ({
            souvenirs: [
              {
                ...souvenirToWire({
                  ...souvenir,
                  ...("text" in change ? { body: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "body",
          change,
        ),
    };
  },
};

const ACHIEVEMENT: Kept = {
  name: "a réalisation",
  list: "/progression/realisations",
  async start(page, text) {
    await signInReady(page);
    const person = await seedPerson(page, "Noé");
    const { achievement } = await seedFullAchievement(page, {
      links: [{ kind: "person", id: person.id }],
      ...(text ? { body: text } : {}),
    });
    return {
      id: achievement.id,
      path: `/progression/realisations/${achievement.id}`,
      before: achievement.body ?? "",
      person: { path: `/people/${person.id}`, name: person.name },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/memories-growth/push",
          (fields_updated_at) => ({
            achievements: [
              {
                ...achievementToWire({
                  ...achievement,
                  ...("text" in change ? { body: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "body",
          change,
        ),
    };
  },
};

/** An item linked to Noé, alone on its line, in the tab its list opens on. */
const keptItem = (
  name: string,
  list: string,
  seed: (page: Page, more: Partial<Pick<Item, "notes" | "links">>) => Promise<Item>,
): Kept => ({
  name,
  list,
  async start(page, text) {
    await signInReady(page);
    const person = await seedPerson(page, "Noé");
    const item = await seed(page, {
      links: [{ kind: "person", id: person.id }],
      ...(text ? { notes: text } : {}),
    });
    return {
      id: item.id,
      path: `/items/${item.id}`,
      before: item.notes ?? "",
      person: { path: `/people/${person.id}`, name: person.name },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/push",
          (fields_updated_at) => ({
            items: [
              {
                ...itemToWire({
                  ...item,
                  ...("text" in change ? { notes: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "notes",
          change,
        ),
    };
  },
});

// Being read, and without another edition.
const BOOK = keptItem("a book", "/lists/books", async (page, more) => {
  const reading = { status: "reading", finishedOn: null, workId: null } as const;
  return (await seedFullBook(page, { ...reading, ...more })).book;
});

const TRACK = keptItem(
  "a track",
  "/music/tracks",
  async (page, more) => (await seedFullTrack(page, { status: "to_listen", ...more })).track,
);

const IDEA: Kept = {
  name: "an idea",
  list: "/lists/ideas",
  async start(page, text = "Repeindre le banc du jardin\nen bleu, comme chez mamie") {
    await signInReady(page);
    const idea = await seedIdea(page, text);
    return {
      id: idea.id,
      path: `/items/${idea.id}`,
      before: text,
      // Its only link: the way back.
      person: { path: "/lists/ideas", name: t("list.ideas") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/push",
          (stamps) => ({
            items: [
              {
                ...itemToWire({
                  ...idea,
                  ...("text" in change
                    ? { notes: change.text, title: ideaTitleFromText(change.text) }
                    : change),
                }),
                // The text and its title go together (021 FR-014).
                fields_updated_at: stamps.notes ? { ...stamps, title: stamps.notes } : stamps,
              },
            ],
          }),
          "notes",
          change,
        ),
    };
  },
};

const PERSON: Kept = {
  name: "a person",
  list: "/people",
  async start(page, text = "Ma cousine, toujours partante pour un pique-nique au bord de l'eau.") {
    await signInReady(page);
    const person = await seedPerson(page, "Léa", { note: text });
    return {
      id: person.id,
      path: `/people/${person.id}`,
      before: text,
      // Linked to nothing: the way back.
      person: { path: "/people", name: t("people.title") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/people-places/push",
          (fields_updated_at) => ({
            persons: [
              {
                ...personToWire({
                  ...person,
                  ...("text" in change ? { note: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
            places: [],
          }),
          "note",
          change,
        ),
    };
  },
};

// Seeded on this device only: the server refuses a recipe whose ouvrage it doesn't know.
const RECIPE = keptItem("a recipe", "/lists/recipes", async (page, more) => {
  const alone = { cookbookId: null, sourcePage: null } as const;
  return (await seedFullRecipe(page, { ...alone, ...more })).recipe;
});

const GOAL: Kept = {
  name: "a goal",
  list: "/progression",
  async start(page, text) {
    await signInReady(page);
    const goal = await seedFullGoal(page, text ? { reflection: text } : {});
    return {
      id: goal.id,
      path: `/progression/objectifs/${goal.id}`,
      before: goal.reflection ?? "",
      // Its only link: the way back.
      person: { path: "/progression", name: t("progression.tab.goals") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/memories-growth/push",
          (fields_updated_at) => ({
            goals: [
              {
                ...goalToWire({
                  ...goal,
                  ...("text" in change ? { reflection: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "reflection",
          change,
        ),
    };
  },
};

/** The note of a day: 280 characters at most. */
const PROJECT_DAY: Kept = {
  name: "a project's day",
  list: "/projects",
  entry: true,
  async start(page, text = "Refonte du login.\nEt deux tests de plus.") {
    await signInReady(page);
    const { project, day } = await seedFullProject(page, text);
    return {
      id: day.id,
      path: `/projects/${project.id}`,
      before: text,
      added: `${WORDS.slice(0, 199)}!`,
      // Its only link: the way back.
      person: { path: "/projects", name: t("codeProjects.list.title") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/code-projects/push",
          (fields_updated_at) => ({
            projects: [codeProjectToWire(project)],
            progress: [
              {
                ...codeProgressToWire({
                  ...day,
                  ...("text" in change ? { note: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "note",
          change,
        ),
    };
  },
};

const COMPOSITION: Kept = {
  name: "a composition",
  list: "/music-practice/compositions",
  async start(page, text) {
    await signInReady(page);
    const { composition } = await seedFullComposition(page, {
      status: "in_progress",
      finishedAt: null,
      linkedTrackIds: null,
      ...(text ? { notes: text } : {}),
    });
    return {
      id: composition.id,
      path: `/music-practice/compositions/${composition.id}`,
      before: composition.notes ?? "",
      // Linked to nothing: the way back.
      person: { path: "/music-practice/compositions", name: t("musicPractice.tabs.compositions") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/music-practice/push",
          (fields_updated_at) => ({
            compositions: [
              {
                ...musicCompositionToWire({
                  ...composition,
                  ...("text" in change ? { notes: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "notes",
          change,
        ),
    };
  },
};

const EXERCISE: Kept = {
  name: "a music exercise",
  list: "/music-practice/apprentissage",
  async start(page, text) {
    await signInReady(page);
    // Without its instrument: this device alone knows it.
    const more = { instrumentId: null, ...(text ? { notes: text } : {}) };
    const { exercise } = await seedFullExercise(page, more);
    return {
      id: exercise.id,
      path: `/music-practice/apprentissage/exercises/${exercise.id}`,
      before: exercise.notes ?? "",
      // Its only link: the way back.
      person: {
        path: "/music-practice/apprentissage#exercises",
        name: t("musicPractice.apprentissage.exercises"),
      },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/music-practice/push",
          (fields_updated_at) => ({
            exercises: [
              {
                ...practiceExerciseToWire({
                  ...exercise,
                  ...("text" in change ? { notes: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "notes",
          change,
        ),
    };
  },
};

const PLANT: Kept = {
  name: "a plant",
  list: "/plants",
  async start(page, text) {
    await signInReady(page);
    const plant = await seedFullPlant(page, text ? { notes: text } : {});
    return {
      id: plant.id,
      path: `/plants/${plant.id}`,
      before: plant.notes ?? "",
      // Its only link: the way back.
      person: { path: "/plants", name: t("plants.title") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/plants-garden/push",
          (fields_updated_at) => ({
            plants: [
              {
                ...plantToWire({
                  ...plant,
                  ...("text" in change ? { notes: change.text } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "notes",
          change,
        ),
    };
  },
};

/** « Note du jour » of the one exercise of a finished workout. */
const WORKOUT: Kept = {
  name: "a workout",
  list: "/fitness/history",
  async start(page, text) {
    await signInReady(page);
    const workout = await seedFullWorkout(page);
    const [exercise] = workout.loggedExercises;
    const noted = (note: string) => [{ ...exercise!, note }];
    if (text)
      await seedLocal(page, { fitnessWorkoutLogs: [{ ...workout, loggedExercises: noted(text) }] });
    return {
      id: workout.id,
      path: `/fitness/workout/${workout.id}`,
      before: text ?? exercise!.note ?? "",
      person: { path: "/fitness", name: t("fitness.workout.back") },
      writeElsewhere: (change) =>
        push(
          page,
          "/api/sync/fitness/push",
          (fields_updated_at) => ({
            workoutLogs: [
              {
                ...fitnessWorkoutLogToWire({
                  ...workout,
                  ...("text" in change ? { loggedExercises: noted(change.text) } : change),
                }),
                fields_updated_at,
              },
            ],
          }),
          "logged_exercises",
          change,
        ),
    };
  },
};

const KEPT = [
  SOUVENIR,
  BOOK,
  RECIPE,
  TRACK,
  IDEA,
  PERSON,
  GOAL,
  ACHIEVEMENT,
  PROJECT_DAY,
  COMPOSITION,
  EXERCISE,
  PLANT,
  WORKOUT,
];

/** Where each page's text is: the store, then the field. */
const TEXTS = [
  ["souvenirs", "body"],
  ["items", "notes"],
  ["persons", "note"],
  ["goals", "reflection"],
  ["achievements", "body"],
  ["codeProgress", "note"],
  ["musicPracticeCompositions", "notes"],
  ["musicPracticeExercises", "notes"],
  ["plants", "notes"],
  ["fitnessWorkoutLogs", "loggedExercises"],
] as const;

type StoredText = { id: string; deletedAt: string | null } & Record<string, unknown>;

const row = async (page: Page, id: string): Promise<StoredText | undefined> => {
  for (const [store] of TEXTS) {
    const found = await storedRow<StoredText>(page, store, id);
    if (found !== undefined) return found;
  }
  return undefined;
};

const stored = async (page: Page, id: string): Promise<string | null | undefined> => {
  const found = await row(page, id);
  const field = TEXTS.map(([, name]) => name).find((name) => found !== undefined && name in found);
  if (field === "loggedExercises") return (found![field] as LoggedExercise[])[0]?.note ?? null;
  return field === undefined ? undefined : (found![field] as string | null);
};
const isDeleted = async (page: Page, id: string) => (await row(page, id))?.deletedAt !== null;

/** The device holds exactly this text. */
async function expectStored(page: Page, id: string, text: string | null): Promise<void> {
  await expect.poll(() => stored(page, id)).toBe(text);
}

/** The words left on the device by this browser's tabs. */
const copies = (page: Page): Promise<string[]> =>
  page.evaluate(
    (prefix) =>
      Object.entries({ ...localStorage })
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => (JSON.parse(value as string) as { text: string }).text),
    COPY_PREFIX,
  );

async function openPage(page: Page, { path }: { path: string }): Promise<void> {
  await page.goto(path);
  await expect(shown(page)).toBeVisible();
}

/** From the list, so that « back » returns there. */
async function openFromList(page: Page, { path }: Started, { list }: Kept): Promise<void> {
  await page.goto(list);
  await page.locator(`a[href="${path}"]`).first().tap();
  await expect(shown(page)).toBeVisible();
}

async function goBackTo(page: Page, { list }: Kept): Promise<void> {
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${list}$`, "u"));
}

/** Opens the text with a tap and types 300 characters at its end, without leaving it. */
async function typeWords(page: Page, before: string, added = WORDS): Promise<string> {
  await expect(words(page)).toContainText(before.slice(0, 40));
  await openField(page, (await words(page).getAttribute("data-field"))!);
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(added);
  await expect(input(page)).toHaveValue(before + added);
  return before + added;
}

test("300 characters are 300 characters", () => {
  expect(WORDS).toHaveLength(300);
  expect(WORDS).toBe(WORDS.trimEnd());
});

// ---------------------------------------------------------------------------------------------
// Leaving the page or the field
// ---------------------------------------------------------------------------------------------

const EXITS: {
  name: string;
  open?: typeof openFromList;
  leave: (page: Page, thing: Started, kept: Kept) => Promise<void>;
}[] = [
  { name: "back", open: openFromList, leave: (page, _thing, kept) => goBackTo(page, kept) },
  {
    name: "a tapped link",
    leave: async (page, { person }) => {
      await page.locator(`main a[href="${person.path}"]`).first().tap();
      await expect(page).toHaveURL(new RegExp(`${person.path}$`, "u"));
    },
  },
  {
    name: "Échap",
    leave: async (page) => {
      await leaveField(page, "escape");
      await expect(input(page)).toHaveCount(0);
    },
  },
  {
    name: "a reload",
    leave: async (page) => {
      await page.reload();
      await expect(shown(page)).toBeVisible();
    },
  },
];

for (const kept of KEPT) {
  test(`${kept.name}, left in four ways: the words are saved, and « Annuler » is there`, async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    for (const { name, open = openPage, leave } of EXITS) {
      await test.step(name, () =>
        inNewTab(page, async (tab) => {
          const thing = await kept.start(tab);
          const { id, before, added } = thing;

          // Undone on the page reached.
          await open(tab, thing, kept);
          const typed = await typeWords(tab, before, added);
          await leave(tab, thing, kept);
          await expect(toast(tab).getByRole("button", { name: t("action.cancel") })).toBeVisible();
          await expectStored(tab, id, typed);
          await undo(tab);
          await expectStored(tab, id, before);
          await expect(toast(tab)).toHaveCount(0);

          // Kept: the page reopened reads them, and nothing is left aside.
          await open(tab, thing, kept);
          await typeWords(tab, before, added);
          await leave(tab, thing, kept);
          await expectStored(tab, id, typed);
          await openPage(tab, thing);
          await expect(words(tab)).toContainText(typed);
          await expect(offer(tab)).toHaveCount(0);
          expect(await copies(tab)).toEqual([]);
        }),
      );
    }
  });
}

test("offline, a link that loads the next page whole keeps the words and « Annuler »", async ({
  page,
  context,
}) => {
  const thing = await SOUVENIR.start(page);
  const { id, before, added, person } = thing;
  // Both pages opened once as documents: the service worker has them.
  await page.goto(person.path);
  await expect(page.getByTestId("person-name-title")).toHaveText(person.name);
  await openPage(page, thing);
  await context.setOffline(true);

  const typed = await typeWords(page, before, added);
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  await page.locator(`main a[href="${person.path}"]`).first().tap();
  await expect(page.getByTestId("person-name-title")).toHaveText(person.name);
  expect(await page.evaluate(() => "__samePage" in window), "a full navigation").toBe(false);
  await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();
  await expectStored(page, id, typed);
  await undo(page);
  await expectStored(page, id, before);

  // Typing until the very end of the page: nothing left the field first.
  await openPage(page, thing);
  await typeWords(page, before, added);
  await page.goto(person.path);
  await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();
  await expectStored(page, id, typed);
  await openPage(page, thing);
  await expect(words(page)).toContainText(typed);
  await context.setOffline(false);
});

// ---------------------------------------------------------------------------------------------
// The app left, or killed
// ---------------------------------------------------------------------------------------------

for (const kept of KEPT) {
  test(`${kept.name}, the app left, or killed: no word is lost`, async ({ page: first }) => {
    test.slow();
    await signInReady(first);
    await test.step("in the background the words are saved and the field stays open", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);
        const typed = await typeWords(page, before, added);

        await sendToBackground(page);
        await expectStored(page, id, typed);
        await comeBack(page);
        await expect(input(page)).toHaveValue(typed);
        await expect(toast(page)).toHaveCount(0);

        // The typing goes on; « Annuler » returns to the text from before all of it (FR-023).
        await page.keyboard.type(" Fin.");
        await leaveField(page, "ok");
        await expectStored(page, id, `${typed} Fin.`);
        await undo(page);
        await expectStored(page, id, before);
      }));

    await test.step("killed in the background, then reopened: the words are in it", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);
        const typed = await typeWords(page, before, added);
        await sendToBackground(page);
        const next = await killAndReopen(page);
        await expect(words(next)).toContainText(typed);
        await expectStored(next, id, typed);
        await expect(offer(next)).toHaveCount(0);
      }));

    await test.step("killed while typing: the words are saved at the next opening, and can be undone", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);
        const typed = await typeWords(page, before, added);
        // The copy is at most one second old (FR-024).
        await expect.poll(() => copies(page), { timeout: 1_000 }).toEqual([typed]);

        const next = await killAndReopen(page);
        await expect(words(next)).toContainText(typed);
        await expect(toast(next)).toContainText(t("edit.found.saved"));
        await expectStored(next, id, typed);
        await undo(next);
        await expectStored(next, id, before);
        expect(await copies(next)).toEqual([]);
      }));

    await test.step("killed after it changed elsewhere: the newer one stays, the words are offered", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);
        const typed = await typeWords(page, before, added);
        await thing.writeElsewhere({ text: OTHER });
        await expectStored(page, id, OTHER);
        await expect.poll(() => copies(page)).toEqual([typed]);

        const next = await killAndReopen(page);
        await expect(offer(next)).toContainText(t("edit.found"));
        await expect(words(next)).toContainText(OTHER);
        expect(await stored(next, id)).toBe(OTHER);

        // Offered as long as nothing was decided.
        await next.reload();
        await offer(next).getByTestId("edit-found-resume").tap();
        await expect(input(next)).toBeFocused();
        await expect(input(next)).toHaveValue(typed);
        expect(await stored(next, id)).toBe(OTHER);
        await leaveField(next, "ok");
        await expectStored(next, id, typed);
        await undo(next);
        await expectStored(next, id, OTHER);
      }));
  });
}

// ---------------------------------------------------------------------------------------------
// Another device
// ---------------------------------------------------------------------------------------------

for (const kept of KEPT) {
  test(`${kept.name}, changed or deleted on another device: the typed words stay`, async ({
    page: first,
  }) => {
    test.slow();
    await signInReady(first);
    await test.step("a sync that changes the text leaves the typed words alone, and « Annuler » brings it", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);

        // Open and not touched yet: the field follows (FR-026).
        await openField(page, (await words(page).getAttribute("data-field"))!);
        const first = `${before} Lu sur l'ordinateur.`;
        await thing.writeElsewhere({ text: first });
        await expect(input(page)).toHaveValue(first);

        const typed = await typeWords(page, first, added);
        await thing.writeElsewhere({ text: OTHER });
        await expectStored(page, id, OTHER);
        await expect(input(page)).toHaveValue(typed);
        await expect(input(page)).toBeFocused();

        await leaveField(page, "ok");
        await expect(toast(page)).toContainText(t("edit.elsewhere"));
        await expectStored(page, id, typed);
        await expect(words(page)).toContainText(typed);
        await undo(page);
        await expectStored(page, id, OTHER);
        await expect(words(page)).toContainText(OTHER);
      }));

    await test.step("deleted on another device while typing: « Restaurer » keeps the words", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openPage(page, thing);
        const typed = await typeWords(page, before, added);
        await thing.writeElsewhere({ deletedAt: new Date().toISOString() });
        await expect.poll(() => isDeleted(page, id)).toBe(true);
        await expect(input(page)).toHaveValue(typed);

        await leaveField(page, "ok");
        await expect(page.getByTestId("edit-gone")).toBeVisible();
        await page.getByTestId("edit-gone-restore").tap();
        await expect.poll(() => isDeleted(page, id)).toBe(false);
        await expectStored(page, id, typed);
        await openPage(page, thing);
        await expect(words(page)).toContainText(typed);
      }));

    // A day has no page of its own to go back from.
    if (kept.entry) return;
    await test.step("deleted on another device, then left by going back: the page restores both", () =>
      inNewTab(first, async (page) => {
        const thing = await kept.start(page);
        const { id, before, added } = thing;
        await openFromList(page, thing, kept);
        const typed = await typeWords(page, before, added);
        await thing.writeElsewhere({ deletedAt: new Date().toISOString() });
        await expect.poll(() => isDeleted(page, id)).toBe(true);
        await goBackTo(page, kept);
        await expect.poll(() => copies(page)).toEqual([typed]);

        await page.goto(thing.path);
        await page.getByTestId("edit-gone-restore").tap();
        await expect(words(page)).toContainText(before.slice(0, 40));
        // In the story, or offered under it.
        if ((await stored(page, id)) !== typed) {
          await offer(page).getByTestId("edit-found-resume").tap();
          await expect(input(page)).toHaveValue(typed);
          await leaveField(page, "ok");
        }
        await expectStored(page, id, typed);
      }));
  });
}

// ---------------------------------------------------------------------------------------------
// Too long, another tab, sign-out
// ---------------------------------------------------------------------------------------------

test("a story too long, left by going back, is offered whole", async ({ page }) => {
  const long = "Une journée de mer. ".repeat(495).trim();
  const kept = SOUVENIR;
  const thing = await kept.start(page, long);
  const { id } = thing;
  await openFromList(page, thing, kept);
  const typed = await typeWords(page, long);
  expect(typed.length).toBeGreaterThan(10_000);
  await goBackTo(page, kept);
  await expect(toast(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(long);

  // Offered on the page, after a load too.
  await page.locator(`a[href="/souvenirs/${id}"]`).first().tap();
  await expect(offer(page)).toBeVisible();
  await page.reload();
  await offer(page).getByTestId("edit-found-resume").tap();
  await expect(input(page)).toHaveValue(typed);
  // Left as it is, it stays open, uncut, with its message.
  await leaveField(page, "ok");
  await expect(words(page).getByTestId("edit-message")).toHaveText(t("memories.error.bodyTooLong"));
  await expect(input(page)).toHaveValue(typed);

  const shorter = typed.slice(0, 10_000).trimEnd();
  await input(page).fill(shorter);
  await leaveField(page, "ok");
  await expectStored(page, id, shorter);
  expect(await copies(page)).toEqual([]);

  // Not wanted: « Oublier » takes the words away for good.
  await openField(page, "body");
  await input(page).fill(typed);
  await page.reload();
  await offer(page).getByTestId("edit-found-forget").tap();
  await expect(offer(page)).toHaveCount(0);
  expect(await copies(page)).toEqual([]);
  await page.reload();
  await expect(title(page)).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(shorter);
});

test("a second tab leaves the first one's words alone, and each tab keeps its own", async ({
  page,
  context,
}) => {
  const thing = await SOUVENIR.start(page);
  const { id, before } = thing;
  await openPage(page, thing);
  const first = await typeWords(page, before);
  await expect.poll(() => copies(page)).toEqual([first]);

  // Opened while the first one types: its words are neither saved nor offered here.
  const second = await context.newPage();
  await openPage(second, thing);
  await expect(words(second)).toContainText(before);
  await expect(offer(second)).toHaveCount(0);
  expect(await stored(second, id)).toBe(before);

  const other = await typeWords(second, before, ` Vu d'ici.${WORDS}`);
  await expect.poll(async () => (await copies(page)).sort()).toEqual([first, other].sort());
  await leaveField(page, "ok");
  await expectStored(page, id, first);
  await expect(input(second)).toHaveValue(other);

  // The last one left wins; it says so, and « Annuler » brings the first one's words back.
  await leaveField(second, "ok");
  await expect(toast(second)).toContainText(t("edit.elsewhere"));
  await expectStored(second, id, other);
  await undo(second);
  await expectStored(second, id, first);
  expect(await copies(page)).toEqual([]);
});

test("a sign-out leaves no word on the device, those of another tab included", async ({
  page,
  context,
}) => {
  test.slow();
  const thing = await SOUVENIR.start(page);
  const { id, before } = thing;
  // A title too long, left by going away: its copy stays on the device.
  await openPage(page, thing);
  await openField(page, "title");
  await title(page).getByTestId("edit-input").fill("Très long ".repeat(30));
  await page.goto("/settings");
  await expect.poll(async () => (await copies(page)).length).toBe(1);

  const second = await context.newPage();
  await openPage(second, thing);
  await typeWords(second, before);
  await expect.poll(async () => (await copies(page)).length).toBe(2);

  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/u);
  await expect(second).toHaveURL(/\/sign-in/u);
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
  expect(await copies(page)).toEqual([]);
  // Nothing of the souvenir either, under any key, in either tab.
  for (const tab of [page, second]) {
    const kept = await tab.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(kept).not.toContain(id);
    expect(kept).not.toContain("jusqu'au phare");
  }
});

// ---------------------------------------------------------------------------------------------
// The split panel of a computer
// ---------------------------------------------------------------------------------------------

test.describe("in the split panel", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  /** « Dune » and « Jacaranda », each with its impressions, side by side in the list. */
  async function startWithTwo(page: Page) {
    await signInReady(page);
    const [first, second] = ["Dune", "Jacaranda"].map((name) =>
      buildItem({ type: "book", title: name, status: "reading", notes: `Les mots de ${name}.` }),
    ) as [Item, Item];
    await seedLocal(page, { items: [first, second] });
    await page.goto("/lists/books");
    const choose = async (book: Item) => {
      await page.locator(`a[href="/items/${book.id}"]`).first().click();
      await expect(title(page)).toContainText(book.title);
      await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
    };
    return { first, second, choose };
  }

  test("another book chosen while a text is open: each one keeps its own words", async ({
    page,
  }) => {
    const { first, second, choose } = await startWithTwo(page);
    await choose(first);
    const typed = await typeWords(page, first.notes!);
    await choose(second);

    // Saved in the book it was typed in; the other one is read, untouched and closed.
    await expectStored(page, first.id, typed);
    expect(await stored(page, second.id)).toBe(second.notes);
    await expect(input(page)).toHaveCount(0);
    await expect(words(page).getByTestId("edit-read")).toHaveText(second.notes!);
    await expect(toast(page)).toContainText(t("edit.saved.notes"));

    // « Annuler » too reaches the first one, and leaves what is being typed in the second alone.
    const other = await typeWords(page, second.notes!, " Et les siens.");
    await undo(page);
    await expectStored(page, first.id, first.notes);
    await expect(input(page)).toHaveValue(other);
    await choose(first);
    await expectStored(page, second.id, other);
    await expect(words(page).getByTestId("edit-read")).toHaveText(first.notes!);
    expect(await stored(page, first.id)).toBe(first.notes);
    await choose(second);
    await expect(words(page).getByTestId("edit-read")).toHaveText(other);
    expect(await copies(page)).toEqual([]);
  });

  test("a text too long is offered in its own book, never in the one chosen after", async ({
    page,
  }) => {
    const { first, second, choose } = await startWithTwo(page);
    await choose(first);
    const shorter = "Une journée de sable.";
    const long = shorter.padEnd(ITEM_TEXT_MAX_LENGTH + 1, " Et du vent.");
    expect(long.trim().length).toBeGreaterThan(ITEM_TEXT_MAX_LENGTH);
    await openField(page, "notes");
    await input(page).fill(long);
    await choose(second);
    await expect(offer(page)).toHaveCount(0);
    await expect(words(page).getByTestId("edit-read")).toHaveText(second.notes!);
    await expect.poll(() => copies(page)).toEqual([long]);
    expect(await stored(page, first.id)).toBe(first.notes);
    expect(await stored(page, second.id)).toBe(second.notes);

    await choose(first);
    await offer(page).getByTestId("edit-found-resume").click();
    await expect(input(page)).toHaveValue(long);
    await input(page).fill(shorter);
    await leaveField(page, "ok");
    await expectStored(page, first.id, shorter);
    expect(await copies(page)).toEqual([]);
    expect(await stored(page, second.id)).toBe(second.notes);
  });
});
