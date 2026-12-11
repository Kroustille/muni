import { expect, test, type Page } from "@playwright/test";

import { signInReady } from "./ideas-helpers";
import { closeQuickAdd, quickAdd } from "./list-helpers";
import { waitForTodayReady } from "./today-helpers";

/**
 * 021 SC-002: noting an idea is instant. Ten offline captures from the Aujourd'hui shortcut on a
 * 4× slower CPU: p95 from the tap to the focused field (`muni:idea-capture`) ≤ 500 ms, and from
 * « Noter l'idée » to the local write (`muni:idea-save`) ≤ 150 ms.
 */

test.use({ viewport: { width: 390, height: 844 } });

const CAPTURES = 10;

/** Nearest-rank percentile. */
function percentile(samples: readonly number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? Number.NaN;
}

function durations(page: Page, name: string): Promise<number[]> {
  return page.evaluate(
    (measure) => performance.getEntriesByName(measure).map((entry) => entry.duration),
    name,
  );
}

test(
  "SC-002: ten offline captures at 4× CPU, p95 ≤ 500 ms to the field and ≤ 150 ms to save",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signInReady(page);
    await waitForTodayReady(page);
    // Cache the shell and the quick-add sheet once, online, like any earlier visit.
    await page.getByTestId("today-capture-idea").click();
    await expect(quickAdd.input(page)).toBeFocused();
    await closeQuickAdd(page);
    await page.evaluate(() => performance.clearMeasures());

    await context.setOffline(true);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    for (let index = 0; index < CAPTURES; index++) {
      await page.getByTestId("today-capture-idea").click();
      await expect(quickAdd.input(page)).toBeFocused();
      await quickAdd.input(page).fill(`Idée ${index + 1}\nune deuxième ligne`);
      await quickAdd.ideaSave(page).click();
      await expect(quickAdd.input(page)).toHaveValue("");
      await closeQuickAdd(page);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await context.setOffline(false);

    const capture = await durations(page, "muni:idea-capture");
    const save = await durations(page, "muni:idea-save");
    expect(capture).toHaveLength(CAPTURES);
    expect(save).toHaveLength(CAPTURES);
    const captureP95 = percentile(capture, 95);
    const saveP95 = percentile(save, 95);
    console.log(
      `SC-002 idea capture p95 ${Math.round(captureP95)} ms (${capture.map(Math.round).join(", ")}), ` +
        `save p95 ${Math.round(saveP95)} ms (${save.map(Math.round).join(", ")})`,
    );
    // Locally the criterion itself; CI's shared runners get the same 1.5× margin as SC-010.
    expect(captureP95).toBeLessThanOrEqual(process.env.CI ? 750 : 500);
    expect(saveP95).toBeLessThanOrEqual(process.env.CI ? 225 : 150);
  },
);
