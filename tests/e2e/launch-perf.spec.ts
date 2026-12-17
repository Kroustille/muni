import { expect, test } from "@playwright/test";

import { signIn } from "./list-helpers";
import { holdRequests, pathStartsWith } from "./slow-network-helpers";
import { seedLocal, todayFixtures } from "./today-helpers";

/**
 * SC-001 (023): with every request held 5 s, a launch on a device that holds the account shows
 * Aujourd'hui's local content in under 1 s after the page loads. Baseline (2026-12-17): as long
 * as the session request takes, so 5 s here.
 *
 * Measured from the document's response end (the page has arrived) to `muni:today-ready` (every
 * block had its first local read, after the session gate rendered the app). Best of 3 reloads,
 * in the `perf` project, which CI runs alone: a sample next to another worker times the CPU it
 * left, never the app.
 */
test(
  "SC-001: Aujourd'hui shows local content under 1 s after the page loads, every request held 5 s",
  { tag: "@perf" },
  async ({ page, context, baseURL }) => {
    test.slow();
    await signIn(page);
    const fixtures = todayFixtures();
    await seedLocal(page, { items: fixtures.items, bookQuotes: [fixtures.quote] });
    // The installed app: the service worker serves the shell, and the first sync is done.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect(page.getByTestId("today-in-progress")).toContainText(fixtures.reading.title);

    const held = await holdRequests(context, {
      match: pathStartsWith(baseURL as string, "/"),
      delayMs: 5_000,
    });
    const samples: number[] = [];
    for (let run = 0; run < 3; run++) {
      await page.reload();
      await expect(page.getByTestId("today-in-progress")).toContainText(fixtures.reading.title, {
        timeout: 15_000,
      });
      samples.push(
        await page.evaluate(() => {
          const ready = performance.getEntriesByName("muni:today-ready")[0]?.startTime;
          const [navigation] = performance.getEntriesByType(
            "navigation",
          ) as PerformanceNavigationTiming[];
          return ready === undefined || !navigation ? Number.NaN : ready - navigation.responseEnd;
        }),
      );
    }
    await held.release();

    const shownAfter = Math.min(...samples); // NaN when a load never set the mark
    console.log(
      `SC-001 Aujourd'hui local content ${Math.round(shownAfter)} ms after the page loaded (best of ${samples.map(Math.round).join(", ")} ms), requests held 5 s`,
    );
    expect(shownAfter).toBeLessThan(1_000);
  },
);
