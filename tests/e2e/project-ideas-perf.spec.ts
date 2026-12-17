import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { rankBetween } from "../../src/domain/ideas/project-rank";
import { codeProgressIdFor, localDay, signInReady } from "./code-projects-helpers";
import { openIdeaRows, openIdeaTitles } from "./project-ideas-page-helpers";
import { buildItem } from "./today-helpers";

/**
 * 024 SC-006: a project page with 200 open ideas (and 60 realized, 120 days of code) at 390 px
 * stays within the 016 budget (SC-010: on screen in under 1 s offline at 4× CPU), and a move
 * writes one row, by drag (keyboard) or by the menu.
 *
 * Measured like Aujourd'hui's SC-010 (today.spec.ts): from the navigation start of an offline
 * reload (shell from the service worker, IndexedDB reads) to `muni:project-ready`, the best of 3
 * reloads in the `perf` project. The rows go straight into the device store (no outbox), as in
 * code-projects-perf.spec.ts.
 *
 * Measured on 2026-12-17 (local production build): ready after 551–554 ms (samples 551–664 ms;
 * the local read to the screen 260–362 ms); one write per move, by drag and by the menu.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const OPEN = 200;
const REALIZED = 60;
const DAYS = 120;

/** Counts the rows the page writes to the `items` store (every put and add). */
async function countItemWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const writes: string[] = [];
    (window as unknown as { __itemWrites: string[] }).__itemWrites = writes;
    for (const method of ["put", "add"] as const) {
      const original = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (
        this: IDBObjectStore,
        ...args: Parameters<IDBObjectStore["put"]>
      ) {
        if (this.name === "items") writes.push(String((args[0] as { id?: string })?.id));
        return original.apply(this, args);
      };
    }
  });
}

const itemWrites = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __itemWrites: string[] }).__itemWrites]);
const resetItemWrites = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __itemWrites: string[] }).__itemWrites.length = 0;
  });

async function seedDevice(
  page: Page,
  rows: { projects: unknown[]; progress: unknown[]; items: unknown[] },
): Promise<void> {
  await page.waitForFunction(async () => {
    const dbs = await indexedDB.databases();
    return dbs.some((db) => db.name === "muni" && (db.version ?? 0) >= 13);
  });
  await page.evaluate(async ({ projects, progress, items }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["codeProjects", "codeProgress", "items"], "readwrite");
      for (const row of projects) tx.objectStore("codeProjects").put(row);
      for (const row of progress) tx.objectStore("codeProgress").put(row);
      for (const row of items) tx.objectStore("items").put(row);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);
}

const instant = (day: string) => `${day}T12:00:00.000Z`;

test(
  "SC-006: a 200-idea project page under 1 s offline at 4× CPU; one write per move",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await countItemWrites(page);
    await signInReady(page);
    await page.goto("/projects");
    await expect(page.getByTestId("projects-empty")).toBeVisible();

    const projectId = randomUUID();
    const project = {
      id: projectId,
      name: "Muni",
      url: null,
      links: [],
      archivedAt: null,
      createdAt: instant(localDay(-400)),
      deletedAt: null,
      fieldsUpdatedAt: {},
    };
    const progress = Array.from({ length: DAYS }, (_, index) => {
      const day = localDay(-(index * 2 + 1));
      return {
        id: codeProgressIdFor(projectId, day),
        projectId,
        progressOn: day,
        note: index % 5 === 0 ? `Note du jour ${index}` : null,
        createdAt: instant(day),
        deletedAt: null,
        fieldsUpdatedAt: {},
      };
    });
    let rank: string | undefined;
    const open = Array.from({ length: OPEN }, (_, index) => {
      rank = rankBetween(rank, undefined);
      return buildItem({
        type: "idea",
        title: `Idée ${index}`,
        notes: `Idée ${index}\nUne deuxième ligne pour la lecture`,
        status: "open",
        projectId,
        projectRank: rank,
        createdAt: instant(localDay(-(index + 1))),
      });
    });
    const realized = Array.from({ length: REALIZED }, (_, index) =>
      buildItem({
        type: "idea",
        title: `Réalisée ${index}`,
        notes: `Réalisée ${index}`,
        status: "realized",
        projectId,
        realizedOn: localDay(-(index * 3 + 2)),
        createdAt: instant(localDay(-(index * 3 + 30))),
      }),
    );
    await seedDevice(page, { projects: [project], progress, items: [...open, ...realized] });

    await page.goto(`/projects/${projectId}`);
    await expect(openIdeaRows(page)).toHaveCount(OPEN);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect(openIdeaRows(page)).toHaveCount(OPEN);

    await context.setOffline(true);
    const cdp = await context.newCDPSession(page);
    const samples: { ready: number; render: number }[] = [];
    for (let run = 0; run < 3; run++) {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.reload();
      await expect(openIdeaRows(page)).toHaveCount(OPEN);
      await expect(page.getByTestId("project-ideas-realized-toggle")).toBeVisible();
      samples.push(
        await page.evaluate(() => ({
          ready: performance.getEntriesByName("muni:project-ready")[0]?.startTime ?? Number.NaN,
          render:
            performance.getEntriesByName("muni:project-render").at(-1)?.duration ?? Number.NaN,
        })),
      );
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }

    // One write per move, still at 4× CPU and offline: a keyboard drag, then the menu.
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const titles = await openIdeaTitles(page);
    await resetItemWrites(page);
    const handle = page.getByTestId("project-idea-handle").nth(150);
    await handle.focus();
    const dragStarted = Date.now();
    await page.keyboard.press("Space");
    for (let step = 0; step < 3; step++) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    const moved = [...titles];
    moved.splice(147, 0, ...moved.splice(150, 1));
    await expect.poll(() => openIdeaTitles(page)).toEqual(moved);
    const dragMs = Date.now() - dragStarted;
    await expect.poll(() => itemWrites(page)).toHaveLength(1);
    const dragWrites = await itemWrites(page);

    await resetItemWrites(page);
    const last = moved.at(-1)!;
    const menuStarted = Date.now();
    await page
      .getByTestId("project-idea-menu")
      .nth(OPEN - 1)
      .click();
    await page.getByTestId("project-idea-action-moveToTop").click();
    await expect.poll(async () => (await openIdeaTitles(page))[0]).toBe(last);
    const menuMs = Date.now() - menuStarted;
    await expect.poll(() => itemWrites(page)).toHaveLength(1);
    // Nothing else trails in after the move.
    await page.waitForTimeout(1_000);
    const menuWrites = await itemWrites(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await context.setOffline(false);

    const readyAt = Math.min(...samples.map((sample) => sample.ready));
    console.log(
      `SC-006 (024) project page with ${OPEN} ideas ready after ${Math.round(readyAt)} ms ` +
        `(best of ${samples.map((sample) => Math.round(sample.ready)).join(", ")} ms; ` +
        `local read to screen ${samples.map((sample) => Math.round(sample.render)).join(", ")} ms); ` +
        `drag ${dragMs} ms, menu move ${menuMs} ms at 4× CPU`,
    );
    expect(dragWrites).toHaveLength(1);
    expect(menuWrites).toHaveLength(1);
    // Locally the 016 budget itself; CI's shared runners get the same margin as SC-010.
    expect(readyAt).toBeLessThan(process.env.CI ? 1500 : 1000);
  },
);
