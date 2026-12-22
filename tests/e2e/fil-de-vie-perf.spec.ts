import { expect, test, type Page } from "@playwright/test";

import { openLife, seedFiveYears } from "./fil-de-vie-helpers";
import { signIn } from "./list-helpers";
import { deviceWithCurrentBuild, pageTraffic, TABS } from "./pages-from-device-helpers";
import { holdRequests } from "./slow-network-helpers";
import { waitForTodayReady } from "./today-helpers";

/**
 * 027 T2741, with 015's five years of history (about 1 800 rows):
 * - SC-003, offline at 4× CPU: the squares, the summary and the first day are painted under 1 s,
 *   the best of 3 loads; a change of period under 300 ms, asking the server nothing;
 * - SC-004, page requests held 5 s: the page under 1 s from the Souvenirs tab and from
 *   « Ta semaine », the best of 3 launches as in `pages-perf`.
 *
 * Measured on 2026-12-22 (local WSL2, prod build, a machine shared with other agents, load 11 to
 * 20: CI's `perf` job gives the figures that count). First view 979 to 1 263 ms, best of 3 at
 * 979, 1 053 and 1 055; change of period 92 to 211 ms, one at 254. From the tab 247 to 488 ms,
 * from « Ta semaine » 262 to 568 ms.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const RUNS = 3;

type Marks = { __shown?: Promise<number>; __changed?: Promise<number> };

/** On each page load: when the first view was painted, from the start of the navigation. */
async function markFirstView(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const parts = ["timeline-squares", "timeline-summary", "timeline-day"];
    (window as unknown as Marks).__shown = new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (parts.some((id) => document.querySelector(`[data-testid=${id}]`) === null)) return;
        observer.disconnect();
        // A task queued by the frame callback runs once that frame is painted.
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => resolve(performance.now());
          port2.postMessage(null);
        });
      });
      observer.observe(document, { childList: true, subtree: true });
    });
  });
}

/**
 * Arms the measure of a change of period: from the finger lifting off the button (the
 * event's own time, so a busy main thread counts) to the frame that paints the new label and the thread's new first day.
 */
function armChange(page: Page): Promise<void> {
  return page.evaluate(() => {
    const label = () => document.querySelector("[data-testid=timeline-period-label]")?.textContent;
    const firstDay = () =>
      document.querySelector("[data-testid=timeline-day]")?.getAttribute("data-date");
    const before = { label: label(), day: firstDay() };
    (window as unknown as Marks).__changed = new Promise((resolve) => {
      let start: number | undefined;
      document.addEventListener("pointerup", (event) => (start = event.timeStamp), {
        once: true,
        capture: true,
      });
      const observer = new MutationObserver(() => {
        if (start === undefined || label() === before.label || firstDay() === before.day) return;
        observer.disconnect();
        const from = start;
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => resolve(performance.now() - from);
          port2.postMessage(null);
        });
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["data-date"],
      });
    });
  });
}

const changed = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as Required<Marks>).__changed);

const list = (times: readonly number[]): string => times.map(Math.round).join("/");

test(
  "SC-003: five years open under 1 s and a period changes under 300 ms, offline at 4× CPU",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signIn(page);
    await seedFiveYears(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await openLife(page);
    await markFirstView(page);
    await context.setOffline(true);
    const cdp = await context.newCDPSession(page);
    const throttle = (rate: number) => cdp.send("Emulation.setCPUThrottlingRate", { rate });

    const loads: number[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      await throttle(4);
      await page.reload();
      loads.push(await page.evaluate(() => (window as unknown as Required<Marks>).__shown));
      await throttle(1);
      await expect(page.getByTestId("timeline-day").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
    }

    // A change of period reads the device's memory: the page asks nothing for itself. The links of
    // the lines it brings into view are prefetched, as everywhere, and no one waits for them.
    const asked: string[] = [];
    page.on("request", (request) => {
      const { pathname, search } = new URL(request.url());
      if (pathname === "/souvenirs" || request.isNavigationRequest()) asked.push(pathname + search);
    });
    await throttle(4);
    const changes: { what: string; took: number }[] = [];
    for (const granularity of ["week", "month", "year"] as const) {
      if (granularity !== "week") {
        await page.getByTestId("timeline-period-granularity").selectOption(granularity);
        await expect(page.getByTestId("timeline-period-next")).toHaveAttribute(
          "aria-disabled",
          "true",
        );
      }
      for (const step of ["prev", "prev", "next"] as const) {
        await armChange(page);
        await page.getByTestId(`timeline-period-${step}`).tap();
        changes.push({ what: granularity, took: await changed(page) });
      }
      await page.getByTestId("timeline-back-to-today").tap();
      await expect(page.getByTestId("timeline-back-to-today")).toHaveCount(0);
    }
    await throttle(1);
    await context.setOffline(false);

    const slowest = Math.max(...changes.map(({ took }) => took));
    console.log(
      `SC-003 first view ${list(loads)} ms; period change ` +
        ["week", "month", "year"]
          .map((kind) => {
            const times = changes.filter(({ what }) => what === kind).map(({ took }) => took);
            return `${kind} ${list(times)} ms`;
          })
          .join("; "),
    );
    expect(asked, "the page asked for again by a change of period").toEqual([]);
    // Locally the criteria themselves; CI's shared runners get the same 1.5× margin as SC-010.
    expect(Math.min(...loads)).toBeLessThan(process.env.CI ? 1_500 : 1_000);
    expect(slowest).toBeLessThan(process.env.CI ? 450 : 300);
  },
);

test(
  "SC-004: from the Souvenirs tab and from « Ta semaine », under 1 s with page requests held 5 s",
  { tag: "@perf" },
  async ({ page, context, baseURL, request }) => {
    test.setTimeout(120_000);
    await deviceWithCurrentBuild(page, request);
    await seedFiveYears(page);

    const entrances = { "nav-slot-souvenirs": [] as number[], "today-week": [] as number[] };
    for (let run = 0; run < RUNS; run += 1) {
      for (const [testId, times] of Object.entries(entrances)) {
        const held = await holdRequests(context, { match: pageTraffic(baseURL), delayMs: 5_000 });
        const app = await context.newPage();
        try {
          await app.goto("/", { waitUntil: "commit" });
          await expect(TABS[0].shown(app)).toBeVisible();
          await waitForTodayReady(app);
          const entrance = app.getByTestId(testId);
          await expect(entrance).toBeVisible();
          const started = Date.now();
          await entrance.tap();
          await expect(app.getByTestId("timeline-squares")).toBeVisible();
          await expect(app.getByTestId("timeline-day").first()).toBeVisible();
          times.push(Date.now() - started);
        } finally {
          await app.close();
          await held.release();
        }
      }
    }
    console.log(
      `SC-004 tab ${list(entrances["nav-slot-souvenirs"])} ms; ` +
        `« Ta semaine » ${list(entrances["today-week"])} ms`,
    );
    for (const [testId, times] of Object.entries(entrances)) {
      expect(Math.min(...times), testId).toBeLessThan(1_000);
    }
  },
);
