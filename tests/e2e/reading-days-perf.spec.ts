import { expect, test, type Page } from "@playwright/test";

import type { ReadingDay } from "../../src/domain/reading-day";
import { undoToast } from "./code-projects-helpers";
import { signIn } from "./list-helpers";
import { buildReadingDays, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";
import { todayLibrary } from "./today-library";

/**
 * 026 T2642, offline at 4× CPU, with the library of 016 SC-010 and 2 000 reading days (one every
 * evening for five and a half years, over fifty books):
 * - SC-001: « ✓ Lu aujourd'hui » is painted within 100 ms of the tap, twenty times;
 * - SC-006: Aujourd'hui is ready under 1 s, the best of 3 reloads as in `today.spec.ts`.
 *
 * Measured on 2026-12-22 (local WSL2, prod build, 390 × 844, 4× CPU, a machine shared with other
 * work, load 6 to 9): tap p95 34, 35 and 97 ms (about 30 ms each, a few taps slower); ready after
 * 740, 866 and 875 ms, over 1 s (1 017 and 1 117 ms) in two runs next to heavier work. The same
 * library without any reading day read the same: 4 pairs of runs in 5 within 22 ms of each other.
 * `launch-perf` the same day: 107 and 148 ms.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const DAYS = 2_000;
const BOOKS = 50;
/** Enough for the 95th percentile to leave one tap out: another program's hiccup, never the app. */
const TAPS = 20;

/** The library, its first book being read since last month and none of it today. */
async function seedLibrary(page: Page): Promise<void> {
  const library = todayLibrary();
  const reading = library.items.find((item) => item.type === "book" && item.status === "reading")!;
  const read = library.items.filter((item) => item.type === "book" && item !== reading);
  const books = [reading, ...read].slice(0, BOOKS);
  const perBook = DAYS / BOOKS;
  const readingDays: ReadingDay[] = [];
  for (const [index, book] of books.entries()) {
    const days = Array.from({ length: perBook }, (_, evening) => ({
      day: parisDateKey(-1 - index * perBook - evening),
      page: 10 * (perBook - evening),
    }));
    readingDays.push(...(await buildReadingDays(book.id, days)));
  }
  expect(readingDays).toHaveLength(DAYS);
  await seedLocal(page, { ...library, readingDays });
}

/** Nearest-rank percentile. */
function percentile(samples: readonly number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? Number.NaN;
}

/**
 * Arms the measure: from the finger lifting off the button (the event's own time, so a busy main
 * thread counts) to the frame that paints the pressed button.
 */
function armMeasure(page: Page): Promise<void> {
  return page.evaluate(() => {
    const button = document.querySelector<HTMLElement>("[data-testid=read-today]")!;
    const w = window as unknown as { __marked?: Promise<number> };
    w.__marked = new Promise<number>((resolve) => {
      let start: number | undefined;
      button.addEventListener("pointerup", (event) => (start = event.timeStamp), { once: true });
      const observer = new MutationObserver(() => {
        if (start === undefined || button.getAttribute("aria-pressed") !== "true") return;
        observer.disconnect();
        const from = start;
        // A task queued by the frame callback runs once that frame is painted.
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => resolve(performance.now() - from);
          port2.postMessage(null);
        });
      });
      observer.observe(button, { attributes: true });
    });
  });
}

test(
  "SC-001, SC-006: the tap shows within 100 ms, and Aujourd'hui is ready under 1 s with 2 000 reading days, offline at 4× CPU",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signIn(page);
    await seedLibrary(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    const button = page.getByTestId("read-today");
    await expect(button).toBeVisible();
    await waitForTodayReady(page);
    await context.setOffline(true);
    const cdp = await context.newCDPSession(page);
    const throttle = (rate: number) => cdp.send("Emulation.setCPUThrottlingRate", { rate });

    const loads: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      await seedLocal(page, {}); // each measured load computes a fresh 014 snapshot
      await throttle(4);
      await page.reload();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await waitForTodayReady(page);
      loads.push(
        await page.evaluate(
          () => performance.getEntriesByName("muni:today-ready")[0]?.startTime ?? Number.NaN,
        ),
      );
      await throttle(1);
    }

    await throttle(4);
    const taps: number[] = [];
    for (let index = 0; index < TAPS; index += 1) {
      await armMeasure(page);
      await button.tap();
      taps.push(
        await page.evaluate(() => (window as unknown as { __marked: Promise<number> }).__marked),
      );
      await undoToast(page).getByRole("button").tap();
      await expect(undoToast(page)).toHaveCount(0);
      await expect(button).toHaveAttribute("aria-pressed", "false");
    }
    await throttle(1);
    await context.setOffline(false);

    const p95 = percentile(taps, 95);
    const readyAt = Math.min(...loads); // NaN when a load never set the mark
    console.log(
      `SC-001 marked p95 ${Math.round(p95)} ms (${taps.map(Math.round).join(", ")}); ` +
        `SC-006 ready after ${Math.round(readyAt)} ms (best of ${loads.map(Math.round).join(", ")} ms)`,
    );
    // Locally the criteria themselves; CI's shared runners get the same 1.5× margin as SC-010.
    expect(p95).toBeLessThanOrEqual(process.env.CI ? 150 : 100);
    expect(readyAt).toBeLessThan(process.env.CI ? 1_500 : 1_000);
  },
);
