import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { codeProgressIdFor, localDay, projectRows, signInReady } from "./code-projects-helpers";

type LocalProject = Record<string, unknown> & { id: string };

/**
 * Writes projects and progress straight into the device store (IndexedDB), like the Aujourd'hui
 * SC-010 test: SC-006 times local reads, and 5 000 rows pulled through sync would take several
 * sync runs (20 pages of 100 rows each). Nothing is queued for the server.
 */
async function seedDevice(
  page: Page,
  projects: LocalProject[],
  progress: Record<string, unknown>[],
): Promise<void> {
  // The app has opened (and upgraded) its database.
  await page.waitForFunction(async () => {
    const dbs = await indexedDB.databases();
    return dbs.some((db) => db.name === "muni" && (db.version ?? 0) >= 11);
  });
  await page.evaluate(
    async ({ projects, progress }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["codeProjects", "codeProgress"], "readwrite");
        for (const row of projects) tx.objectStore("codeProjects").put(row);
        for (const row of progress) tx.objectStore("codeProgress").put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { projects, progress },
  );
}

/** The last `name` measure of this page load (code-projects-marks.ts), in ms. */
async function measured(page: Page, name: string): Promise<number> {
  return page.evaluate(
    (wanted) => performance.getEntriesByName(wanted).at(-1)?.duration ?? Number.NaN,
    name,
  );
}

const instant = (day: string) => `${day}T12:00:00.000Z`;

/**
 * SC-006, from the local read's start to the screen with its data: the list with 50 projects and
 * 5 000 days, a page with 1 000 days (each < 300 ms, best of 3 offline reloads), and a tap's
 * local write (< 100 ms).
 */
test(
  "SC-006: list and page under 300 ms offline with 5 000 days; a tap writes under 100 ms",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signInReady(page);
    await page.goto("/projects");
    await expect(page.getByTestId("projects-empty")).toBeVisible();

    // Projet 0 has 1 000 days; the 49 others 82 each: 5 018 days in all.
    const projects: LocalProject[] = Array.from({ length: 50 }, (_, n) => ({
      id: randomUUID(),
      name: `Projet ${n}`,
      url: null,
      links: [],
      archivedAt: null,
      createdAt: instant(localDay(n === 0 ? -1100 : -120)),
      deletedAt: null,
      fieldsUpdatedAt: {},
    }));
    const progress = projects.flatMap((project, n) =>
      Array.from({ length: n === 0 ? 1000 : 82 }, (_, index) => {
        const day = localDay(-(index + 1));
        return {
          id: codeProgressIdFor(project.id, day),
          projectId: project.id,
          progressOn: day,
          note: null,
          createdAt: instant(day),
          deletedAt: null,
          fieldsUpdatedAt: {},
        };
      }),
    );
    expect(progress).toHaveLength(5018);
    await seedDevice(page, projects, progress);
    await page.reload();
    await expect(projectRows(page)).toHaveCount(50);
    const projectUrl = `/projects/${projects[0]!.id}`;
    await page.goto(projectUrl);
    await expect(page.getByTestId("project-day-row").first()).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

    const bestOf3 = async (ready: () => Promise<void>, measure: string) => {
      const samples: number[] = [];
      for (let run = 0; run < 3; run++) {
        await page.reload();
        await ready();
        samples.push(await measured(page, measure));
      }
      return { best: Math.min(...samples), samples };
    };

    await context.setOffline(true);
    const detail = await bestOf3(
      () => expect(page.getByTestId("project-day-row").first()).toBeVisible(),
      "muni:project-render",
    );
    await page.getByTestId("project-today").click();
    await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
    const write = await measured(page, "muni:code-write");
    await context.setOffline(false);

    await page.goto("/projects");
    await expect(projectRows(page)).toHaveCount(50);
    await context.setOffline(true);
    const list = await bestOf3(
      () => expect(projectRows(page)).toHaveCount(50),
      "muni:projects-render",
    );
    await context.setOffline(false);

    console.log(
      `SC-006 list ${Math.round(list.best)} ms (${list.samples.map(Math.round).join(", ")}), ` +
        `page ${Math.round(detail.best)} ms (${detail.samples.map(Math.round).join(", ")}), ` +
        `write ${Math.round(write)} ms`,
    );
    expect(list.best).toBeLessThan(300);
    expect(detail.best).toBeLessThan(300);
    expect(write).toBeLessThan(100);
  },
);
