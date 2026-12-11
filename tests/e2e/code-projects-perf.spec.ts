import { expect, test, type Page } from "@playwright/test";
import {
  localDay,
  projectRows,
  seedCodeProjects,
  signInReady,
  type SeedProject,
} from "./code-projects-helpers";

/** Days of progress on the device (IndexedDB `codeProgress`). */
async function localProgressCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const count = await new Promise<number>((resolve, reject) => {
      const request = db.transaction("codeProgress").objectStore("codeProgress").count();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return count;
  });
}

/** The last `name` measure of this page load (code-projects-marks.ts), in ms. */
async function measured(page: Page, name: string): Promise<number> {
  return page.evaluate(
    (wanted) => performance.getEntriesByName(wanted).at(-1)?.duration ?? Number.NaN,
    name,
  );
}

const daysBack = (count: number) => Array.from({ length: count }, (_, n) => localDay(-(n + 1)));

/**
 * SC-006, from the local read's start to the screen with its data: the list with 50 projects and
 * 5 000 days, a page with 1 000 days (each < 300 ms, best of 3 offline reloads), and a tap's
 * local write (< 100 ms).
 */
test(
  "SC-006: list and page under 300 ms offline with 5 000 days; a tap writes under 100 ms",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.setTimeout(240_000);
    await signInReady(page);
    const projects: SeedProject[] = [
      { name: "Projet 0", createdDaysAgo: 1100, days: daysBack(1000) },
      ...Array.from({ length: 49 }, (_, n) => ({
        name: `Projet ${n + 1}`,
        createdDaysAgo: 120,
        days: daysBack(82),
      })),
    ];
    const total = 1000 + 49 * 82;
    const ids = await seedCodeProjects(page, projects);

    await page.goto("/projects");
    await expect(projectRows(page)).toHaveCount(50, { timeout: 60_000 });
    // A sync run pulls 20 pages of 100 rows at most: a reload starts the next run.
    await expect
      .poll(
        async () => {
          const count = await localProgressCount(page);
          if (count < total) await page.reload();
          return count;
        },
        { timeout: 150_000, intervals: [3_000] },
      )
      .toBe(total);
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
    const list = await bestOf3(
      () => expect(projectRows(page)).toHaveCount(50),
      "muni:projects-render",
    );
    await context.setOffline(false);

    await page.goto(`/projects/${ids["Projet 0"]}`);
    await expect(page.getByTestId("project-day-row").first()).toBeVisible();
    await context.setOffline(true);
    const detail = await bestOf3(
      () => expect(page.getByTestId("project-day-row").first()).toBeVisible(),
      "muni:project-render",
    );

    await page.getByTestId("project-today").click();
    await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
    const write = await measured(page, "muni:code-write");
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
