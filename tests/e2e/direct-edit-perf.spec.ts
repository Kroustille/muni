import { expect, test, type Page } from "@playwright/test";

import { PHONE, signInReady } from "./code-projects-helpers";
import { leaveField, seedFullSouvenir } from "./direct-edit-helpers";

/**
 * 028 T2837, SC-007, on a phone at 4× CPU: from the touch to the cursor in the field under 100 ms,
 * for a title and for a 10 000 character text; while typing in that text no task over 50 ms, and
 * one copy of its words written in under 4 ms. Measured in the page. CI's `perf` job runs it alone.
 */
test.use(PHONE);

const RUNS = 5;
/** CI's shared runners get the same 1.5× margin as 025 SC-002. */
const MARGIN = process.env.CI ? 1.5 : 1;
const OPEN_MS = 100 * MARGIN;
const TASK_MS = 50 * MARGIN;
const COPY_MS = 4 * MARGIN;

const LONG = "On a marché le long de la mer. ".repeat(330).slice(0, 9_900).trim();

type Probe = { opened: number[]; tasks: number[]; copies: number[] };
type Probed = { __probe: Probe };

const median = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;
const rounded = (values: readonly number[]) => values.map((ms) => Math.round(ms * 10) / 10);

/** From the finger down to the frame that shows the cursor; long tasks; time of each copy. */
function installProbe(page: Page): Promise<void> {
  return page.evaluate(() => {
    const probe: Probe = { opened: [], tasks: [], copies: [] };
    Object.assign(window, { __probe: probe });
    let touched = Number.NaN;
    document.addEventListener("pointerdown", (event) => (touched = event.timeStamp), true);
    document.addEventListener(
      "focusin",
      (event) => {
        if (!(event.target instanceof HTMLTextAreaElement)) return;
        const from = touched;
        // The task after the next frame: the cursor is on the screen.
        requestAnimationFrame(() =>
          setTimeout(() => probe.opened.push(performance.now() - from), 0),
        );
      },
      true,
    );
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) probe.tasks.push(entry.duration);
    }).observe({ type: "longtask" });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      const start = performance.now();
      setItem.call(this, key, value);
      if (key.startsWith("muni.unfinished:")) probe.copies.push(performance.now() - start);
    };
  });
}

const probe = (page: Page) => page.evaluate(() => (window as unknown as Probed).__probe);

test(
  "SC-007: a text opens under 100 ms at 4× CPU, and typing in 10 000 characters stays smooth",
  { tag: "@perf" },
  async ({ page, context }) => {
    test.slow();
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page, { body: LONG });
    await page.goto(`/souvenirs/${souvenir.id}`);
    const field = (name: string) => page.locator(`[data-field="${name}"]`);
    await expect(field("body")).toContainText(LONG.slice(0, 60));
    await installProbe(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const opened: Record<string, number[]> = {};
    for (const name of ["title", "body"]) {
      for (let run = 1; run <= RUNS; run += 1) {
        await field(name).getByTestId("edit-read").tap();
        await expect.poll(async () => (await probe(page)).opened.length).toBe(run);
        await leaveField(page, "escape");
        await expect(page.getByTestId("edit-input")).toHaveCount(0);
      }
      opened[name] = await page.evaluate(() =>
        (window as unknown as Probed).__probe.opened.splice(0),
      );
    }

    await field("body").getByTestId("edit-read").tap();
    await expect(page.getByTestId("edit-input")).toBeFocused();
    // What the opening cost is measured above.
    await expect.poll(async () => (await probe(page)).opened.length).toBe(1);
    await page.evaluate(() => {
      const { tasks, copies } = (window as unknown as Probed).__probe;
      tasks.length = 0;
      copies.length = 0;
    });
    await page.keyboard.type("Le vent s'est levé, et on est rentrés en courant. ", { delay: 60 });
    await expect.poll(async () => (await probe(page)).copies.length).toBeGreaterThan(2);
    const { tasks, copies } = await probe(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

    console.log(
      `SC-007 opened: title ${rounded(opened.title!).join("/")} ms, ` +
        `10 000 characters ${rounded(opened.body!).join("/")} ms; ` +
        `long tasks while typing: ${rounded(tasks).join("/") || "none"}; ` +
        `copies ${rounded(copies).join("/")} ms`,
    );
    expect(median(opened.title!), "title").toBeLessThan(OPEN_MS);
    expect(median(opened.body!), "10 000 characters").toBeLessThan(OPEN_MS);
    expect(Math.max(0, ...tasks), "longest task while typing").toBeLessThanOrEqual(TASK_MS);
    expect(median(copies), "one copy").toBeLessThan(COPY_MS);
  },
);
