import { expect, test, type Page } from "@playwright/test";

import { deviceWithCurrentBuild, pageTraffic, TABS } from "./pages-from-device-helpers";
import { holdRequests } from "./slow-network-helpers";

/**
 * SC-004 (023 US3): with every page request held 5 s, on a device that stored the current build,
 * a cold launch and a switch to each of the four bottom-bar tabs show their page in under 1 s.
 * Best of 3 runs each (the `perf` project runs alone, one worker).
 *
 * Measured on 2026-12-17 (local production build, page requests held 5 s):
 * - before 023: the tabs waited for their prefetch, 10.4 s / 4.9 s / 0.05 s; the launch waited
 *   for the network through navigation preload (1.1 s at 1 s latency; Playwright cannot hold it);
 * - after: launch 86–126 ms, tabs 62–93 ms (1 s latency: launch 114–127 ms).
 */

test.use({ viewport: { width: 390, height: 844 } });

const BUDGET_MS = 1_000;
const RUNS = 3;

async function timed(action: () => Promise<void>): Promise<number> {
  const started = Date.now();
  await action();
  return Date.now() - started;
}

test(
  "SC-004: a cold launch and the four tabs under 1 s with page requests held 5 s",
  { tag: "@perf" },
  async ({ page, context, baseURL, request }) => {
    test.setTimeout(120_000);
    await deviceWithCurrentBuild(page, request);

    const launches: number[] = [];
    const switches = new Map<string, number[]>(TABS.map((tab) => [tab.slot, []]));
    for (let run = 0; run < RUNS; run += 1) {
      const held = await holdRequests(context, { match: pageTraffic(baseURL), delayMs: 5_000 });
      let launched: Page | null = null;
      try {
        launched = await context.newPage();
        const app = launched;
        launches.push(
          await timed(async () => {
            await app.goto("/", { waitUntil: "commit" });
            await expect(TABS[0].shown(app)).toBeVisible();
          }),
        );
        for (const tab of [...TABS.slice(1), TABS[0]]) {
          switches.get(tab.slot)!.push(
            await timed(async () => {
              await app.getByTestId(`nav-slot-${tab.slot}`).click();
              await expect(tab.shown(app)).toBeVisible();
            }),
          );
        }
      } finally {
        await launched?.close();
        await held.release();
      }
    }

    const best = (times: number[]) => Math.min(...times);
    console.log(
      `SC-004 launch ${launches.join("/")} ms; ` +
        [...switches].map(([slot, times]) => `${slot} ${times.join("/")} ms`).join("; "),
    );
    expect(best(launches), "cold launch").toBeLessThan(BUDGET_MS);
    for (const [slot, times] of switches) expect(best(times), slot).toBeLessThan(BUDGET_MS);
  },
);
