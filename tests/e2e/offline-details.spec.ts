import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { SHELL_ID, shellUrl } from "../../src/composition/page-shells";
import { listDynamicAppRoutes } from "../../src/composition/static-app-routes";
import {
  seedBareAchievement,
  seedBareBook,
  seedBareComposition,
  seedBareCulture,
  seedBareDjSet,
  seedBareExercise,
  seedBareGoal,
  seedBarePiece,
  seedBarePlant,
  seedBareSession,
  seedBareSouvenir,
  seedPerson,
  seedPlace,
  seedProject,
} from "./direct-edit-helpers";
import { workout } from "./fil-de-vie-helpers";
import {
  addSessionExercise,
  createSession,
  finishWorkout,
  readLocalWorkouts,
  startSession,
} from "./fitness-helpers";
import { itemTitle } from "./list-helpers";
import { pageTraffic, precacheName, seenBy, signInWithWorker } from "./pages-from-device-helpers";
import { holdRequests } from "./slow-network-helpers";
import { parisDateKey, seedLocal } from "./today-helpers";

/**
 * 023 FR-007 (2026-12-23): a page with a dynamic segment opens from the device, even one never
 * opened there. The worker stored one shell per route on install and puts the id of the address
 * in it. The routes come from the file system: a new one fails here until it has its line below.
 */

test.use({ viewport: { width: 390, height: 844 } });

const ROUTES = listDynamicAppRoutes(join(process.cwd(), "src/app"));

type Thing = {
  /** Writes one on this device; gives its id, and what its page shows. */
  seed: (page: Page) => Promise<{ id: string; shows: string }>;
  /** A page that lists it. */
  from: string;
};

const titled = async (row: Promise<{ id: string; title: string }>) => {
  const { id, title } = await row;
  return { id, shows: title };
};
const named = async (row: Promise<{ id: string; name: string }>) => {
  const { id, name } = await row;
  return { id, shows: name };
};

const THINGS: Record<string, Thing> = {
  "/items/[id]": { seed: (page) => titled(seedBareBook(page)), from: "/lists/books" },
  "/souvenirs/[id]": { seed: (page) => titled(seedBareSouvenir(page)), from: "/souvenirs" },
  "/people/[id]": { seed: (page) => named(seedPerson(page, "Léa")), from: "/people" },
  "/places/[id]": { seed: (page) => named(seedPlace(page, "Biarritz")), from: "/places" },
  "/projects/[id]": { seed: (page) => named(seedProject(page, "Carnet")), from: "/projects" },
  "/plants/[id]": { seed: (page) => titled(seedBarePlant(page)), from: "/plants" },
  "/plants/potager/[id]": {
    seed: (page) => titled(seedBareCulture(page)),
    from: "/plants/potager",
  },
  "/progression/objectifs/[id]": {
    seed: (page) => titled(seedBareGoal(page)),
    from: "/progression",
  },
  "/progression/realisations/[id]": {
    seed: (page) => titled(seedBareAchievement(page)),
    from: "/progression/realisations",
  },
  "/music-practice/compositions/[id]": {
    seed: (page) => titled(seedBareComposition(page)),
    from: "/music-practice/compositions",
  },
  "/music-practice/dj-sets/[id]": {
    seed: (page) => titled(seedBareDjSet(page)),
    from: "/music-practice/dj-sets",
  },
  "/music-practice/apprentissage/exercises/[id]": {
    seed: (page) => titled(seedBareExercise(page)),
    from: "/music-practice/apprentissage",
  },
  "/music-practice/apprentissage/pieces/[id]": {
    seed: (page) => titled(seedBarePiece(page)),
    from: "/music-practice/apprentissage",
  },
  "/fitness/sessions/[id]": {
    seed: (page) => titled(seedBareSession(page)),
    from: "/fitness/sessions",
  },
  "/fitness/workout/[id]": {
    seed: async (page) => {
      const log = workout("Jambes", parisDateKey(-1));
      await seedLocal(page, { fitnessWorkoutLogs: [log] });
      return { id: log.id, shows: "Jambes" };
    },
    from: "/fitness/history",
  },
  "/fitness/exercises/[exerciseId]/progression": {
    seed: async () => ({ id: "developpe-couche-barre", shows: "Développé couché à la barre" }),
    from: "/fitness/exercises",
  },
};

const pathOf = (route: string, id: string) => shellUrl(route).replace(SHELL_ID, id);

/** What the page reports: a hydration mismatch, an exception. A failed request is not one. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to (load resource|fetch)/.test(message.text()))
      errors.push(message.text());
  });
  return errors;
}

test("offline, every detail page opens though never opened before: by its address, by a tap, or gone", async ({
  page,
  context,
}) => {
  test.slow();
  expect(
    ROUTES.filter((route) => !(route in THINGS)),
    "a line in THINGS",
  ).toEqual([]);

  await signInWithWorker(page);
  const seeded: { route: string; from: string; path: string; shows: string }[] = [];
  for (const route of ROUTES) {
    const { seed, from } = THINGS[route];
    const { id, shows } = await seed(page);
    seeded.push({ route, from, path: pathOf(route, id), shows });
  }

  await context.setOffline(true);
  const app = await context.newPage();
  const errors = pageErrors(app);
  const shown = (text: string) => app.getByText(text).filter({ visible: true }).first();
  for (const { route, from, path, shows } of seeded) {
    await test.step(route, async () => {
      const response = await app.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(response?.fromServiceWorker(), path).toBe(true);
      await expect(shown(shows), path).toBeVisible();

      await app.goto(from);
      await app.locator(`a[href="${path}"]`).filter({ visible: true }).first().click();
      await expect(app).toHaveURL((url) => url.pathname === path);
      await expect(shown(shows), `${path} from ${from}`).toBeVisible();

      // Nothing of that id on the device: Muni says so, in its own shell.
      const gone = pathOf(route, randomUUID());
      expect((await app.goto(gone))?.status(), gone).toBe(200);
      await expect(app).toHaveURL((url) => url.pathname === gone);
      await expect(app.getByTestId("nav-slot-library"), gone).toBeAttached();
      await expect(app.getByText(shows), gone).toHaveCount(0);
    });
  }
  expect(errors).toEqual([]);
  await context.setOffline(false);
});

test("offline, a séance made on the spot is started, logged and finished, then syncs", async ({
  page,
  context,
}) => {
  await signInWithWorker(page);
  await context.setOffline(true);

  const template = await createSession(page, "Au sous-sol");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await startSession(page);
  const block = page.getByTestId("fitness-exercise-block-squat-barre");
  await block.getByTestId("fitness-set-reps").first().fill("5");
  await block.getByTestId("fitness-set-charge").first().fill("80");
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises[0]?.sets[0])
    .toMatchObject({ reps: 5, chargeKg: 80 });
  // Killed and reopened in the middle: the page and its sets are there.
  await page.reload();
  await expect(block.getByTestId("fitness-set-charge").first()).toHaveValue("80");
  await finishWorkout(page);
  const [log] = await readLocalWorkouts(page);

  await context.setOffline(false);
  await expect
    .poll(
      async () => {
        const answer = await page.request.get("/api/sync/fitness/pull?limit=100");
        return answer.text();
      },
      { timeout: 20_000 },
    )
    .toContain(log.id);
  const pulled = await (await page.request.get("/api/sync/fitness/pull?limit=100")).text();
  expect(pulled).toContain(template);
  expect(pulled).toContain("squat-barre");
});

test("a shell is the server's own page with another id; a query, a hash and the history are the address's", async ({
  page,
  context,
  baseURL,
}) => {
  await signInWithWorker(page);
  const book = await seedBareBook(page, "Jacaranda");
  const other = await seedBareBook(page, "Dune");

  // Byte for byte what the server answers for this id.
  const precache = await precacheName(page);
  for (const route of ROUTES) {
    const shell = await page.evaluate(
      async ({ name, path }) => {
        const cache = await caches.open(name);
        return (await cache.match(path, { ignoreSearch: true }))?.text();
      },
      { name: precache, path: shellUrl(route) },
    );
    const id = randomUUID();
    const served = await (await page.request.get(pathOf(route, id))).text();
    expect(shell?.replaceAll(SHELL_ID, id) === served, `${route} for ${id}`).toBe(true);
    // React's long texts carry their length (`1f:T4a2,`): with an id in one, an exercise's slug,
    // shorter than the shell's own id, would break the page.
    expect(shell, route).not.toMatch(/(\\n|")[0-9a-f]+:T[0-9a-f]+,/);
  }

  const { match, seen } = seenBy(pageTraffic(baseURL));
  const held = await holdRequests(context, { match, forever: true });
  const app = await context.newPage();
  const errors = pageErrors(app);
  try {
    const path = `/items/${book.id}`;
    const response = await app.goto(`${path}?edit=1&from=e2e#notes`);
    expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
    await expect(itemTitle(app)).toHaveText("Jacaranda");
    // The page read its own query: `edit` goes (028), the rest stays.
    await expect(app).toHaveURL(new RegExp(`${path}\\?from=e2e#notes$`));
    expect(await app.content()).not.toContain(SHELL_ID);

    // From a page opened so: on in the app, back, forward, and a reload.
    await app.getByTestId("nav-slot-library").click();
    await expect(app).toHaveURL(/\/library$/);
    await app.goBack();
    await expect(app).toHaveURL(new RegExp(`${path}\\?from=e2e#notes$`));
    await expect(itemTitle(app)).toHaveText("Jacaranda");
    await app.goForward();
    await expect(app).toHaveURL(/\/library$/);
    await app.goto(`/items/${other.id}`);
    await expect(itemTitle(app)).toHaveText("Dune");
    await app.reload();
    await expect(itemTitle(app)).toHaveText("Dune");
    expect(seen.filter((request) => request.document)).toEqual([]);
  } finally {
    await held.release();
  }

  // An id that isn't one of Muni's goes to the server, which escapes it.
  const hostile = `/items/${encodeURIComponent('"</script><script>window.__hostile=1</script>')}`;
  const asked = seenBy(pageTraffic(baseURL));
  const watch = await holdRequests(context, { match: asked.match, delayMs: 0 });
  try {
    await app.goto(hostile);
    await expect(app.getByTestId("nav-slot-library")).toBeAttached();
    expect(asked.seen.filter((request) => request.document)).toHaveLength(1);
    expect(await app.evaluate(() => "__hostile" in window)).toBe(false);
  } finally {
    await watch.release();
  }
  expect(errors).toEqual([]);
});
