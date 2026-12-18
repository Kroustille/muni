import { expect, test, type Page } from "@playwright/test";

import { openList, openQuickAddType, quickAdd, signIn } from "./list-helpers";

/**
 * 025 SC-002: the units put forward show with the row, within 100 ms of the keystroke at 4× CPU,
 * with no network request. In quick add under « Courses », the field holds « 2 kg pomm » (an
 * unknown product: every unit shows, no « Autre unité »); the keystroke « e » makes it
 * « pommes »' weight units, with « Autre unité » for the rest. Measured in the page, from the
 * keydown to the DOM change, ten times.
 *
 * Measured on 2026-12-18 (local WSL2, prod build, 390 × 844, 4× CPU): p95 11 ms, max 11 ms
 * (8–11 ms over the ten keystrokes), 0 requests. SC-008, rerun the same day with the catalog in
 * the shell: `pages-perf` Aujourd'hui local content 88 ms after load, Idées 84–91 ms;
 * `launch-perf` launch 116–122 ms, pages 63–96 ms. Both green.
 */

test.use({ viewport: { width: 390, height: 844 } });

const SAMPLES = 10;

/** Nearest-rank percentile. */
function percentile(samples: readonly number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? Number.NaN;
}

/** Arms the measure: the next keydown in the field starts it, « Autre unité » showing ends it. */
function armMeasure(page: Page): Promise<void> {
  return page.evaluate(() => {
    const input = document.querySelector<HTMLTextAreaElement>("[data-testid=quick-add-input]")!;
    const target = "[data-testid=quick-add-quantity-other]";
    const w = window as unknown as { __unitsShown?: Promise<number> };
    w.__unitsShown = new Promise<number>((resolve) => {
      let start: number | undefined;
      input.addEventListener(
        "keydown",
        () => {
          start = performance.now();
        },
        { capture: true, once: true },
      );
      const observer = new MutationObserver(() => {
        if (start === undefined || document.querySelector(target) === null) return;
        observer.disconnect();
        resolve(performance.now() - start);
      });
      observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    });
  });
}

test(
  "SC-002: the put-forward units within 100 ms of the keystroke at 4× CPU, with no request",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signIn(page);
    await openList(page, "shopping");
    await openQuickAddType(page, "shopping");
    await quickAdd.input(page).fill("2 kg pommes");
    await expect(page.getByTestId("quick-add-quantity-other")).toBeVisible();

    await context.setOffline(true);
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const samples: number[] = [];
    for (let index = 0; index < SAMPLES; index++) {
      await quickAdd.input(page).fill("2 kg pomm");
      await expect(page.getByTestId("quick-add-quantity-unit-l")).toBeVisible();
      await expect(page.getByTestId("quick-add-quantity-other")).toHaveCount(0);
      await armMeasure(page);
      await quickAdd.input(page).press("e");
      samples.push(
        await page.evaluate(
          () => (window as unknown as { __unitsShown: Promise<number> }).__unitsShown,
        ),
      );
      await expect(page.getByTestId("quick-add-quantity-unit-kg")).toBeVisible();
      await expect(page.getByTestId("quick-add-quantity-unit-l")).toHaveCount(0);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await context.setOffline(false);

    const p95 = percentile(samples, 95);
    console.log(
      `SC-002 units shown p95 ${Math.round(p95)} ms (${samples.map(Math.round).join(", ")}), ` +
        `${requests.length} requests`,
    );
    expect(requests).toEqual([]);
    // Locally the criterion itself; CI's shared runners get the same 1.5× margin as 021 SC-002.
    expect(p95).toBeLessThanOrEqual(process.env.CI ? 150 : 100);
  },
);
