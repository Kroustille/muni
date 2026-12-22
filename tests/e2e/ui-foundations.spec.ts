import { expect, test, type Page } from "@playwright/test";

import { quickAdd, signIn, t } from "./list-helpers";
import { openListTab, row, swipeRow } from "./list-row-helpers";
import { seedLocal, todayFixtures, waitForTodayReady } from "./today-helpers";

/**
 * 016 UI foundations (T1615, T1688): the Sheet is a native modal dialog — Tab stays inside, Esc
 * closes it and focus goes back to the control that opened it, a drag on the grab handle
 * dismisses it on a phone, and it only fades under reduced motion. The three faces are served by
 * the app itself. At 200 % text, rows grow instead of clipping; under reduced motion a swipe
 * acts without a slide. Réglages › Apparence (Clair/Sombre) is covered by home-pwa.spec.ts.
 */

test.use({ viewport: { width: 390, height: 844 } });

async function openQuickAdd(page: Page): Promise<void> {
  await page.getByTestId("nav-quick-add").click();
  await expect(quickAdd.sheet(page)).toBeVisible();
  await expect(quickAdd.input(page)).toBeFocused();
}

/** Whether the focused element sits inside the open quick-add sheet. */
function focusInSheet(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.activeElement?.closest('[data-testid="quick-add-sheet"]') !== null,
  );
}

test("quick add is a modal dialog: Tab stays inside, Esc closes it and focus returns to +", async ({
  page,
}) => {
  await signIn(page);
  await openQuickAdd(page);

  const dialog = page.locator("dialog[open]");
  await expect(dialog).toHaveCount(1);
  expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);

  // Forward and backward through every control, twice round: focus never leaves the sheet.
  await quickAdd.input(page).fill("Dune");
  for (let step = 0; step < 30; step += 1) {
    await page.keyboard.press("Tab");
    expect(await focusInSheet(page), `Tab ${step + 1}`).toBe(true);
  }
  for (let step = 0; step < 10; step += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await focusInSheet(page), `Shift+Tab ${step + 1}`).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(quickAdd.sheet(page)).toBeHidden();
  await expect(page.getByTestId("nav-quick-add")).toBeFocused();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

/**
 * Where to press the grab handle, once the panel is at rest: flush with the bottom of the
 * viewport, so neither sliding in nor settling back. A press measured mid-slide misses the
 * handle and lands on the backdrop.
 */
async function handlePoint(page: Page): Promise<{ x: number; y: number }> {
  await expect
    .poll(async () => {
      const panel = (await quickAdd.sheet(page).boundingBox())!;
      return panel.y + panel.height;
    })
    .toBeCloseTo(844, 0);
  const box = (await page.getByTestId("sheet-grab").boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + 6 }; // on the handle bar, above the title
  // Without this, a press beside the handle could still close the sheet, as a backdrop click.
  const onHandle = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="sheet-grab"]') != null,
    point,
  );
  expect(onHandle).toBe(true);
  return point;
}

test("a drag down on the grab handle dismisses the sheet; a short one snaps back", async ({
  page,
}) => {
  await signIn(page);
  await openQuickAdd(page);

  // 20 px, slowly: not a dismissal, the panel settles back.
  const first = await handlePoint(page);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x, first.y + 20, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(quickAdd.sheet(page)).toBeVisible();

  // Past the threshold (30 % of the panel, at most 160 px) and still inside the viewport.
  const { x, y } = await handlePoint(page);
  const panel = (await quickAdd.sheet(page).boundingBox())!;
  const distance = Math.min(200, Math.max(panel.height * 0.5, 60));
  expect(y + distance).toBeLessThan(844);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + distance, { steps: 12 });
  await page.mouse.up();
  await expect(quickAdd.sheet(page)).toBeHidden();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("under reduced motion the sheet fades in instead of sliding", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await openQuickAdd(page);
  const animation = await quickAdd
    .sheet(page)
    .evaluate((panel) => getComputedStyle(panel).animationName);
  expect(animation).toBe("sheet-fade-in");
});

test("fonts are served by the app, never by a third party", async ({ page, baseURL }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fonts.push(request.url());
  });
  await signIn(page);
  // Newsreader (the user's own words) loads with the first text that uses it.
  await openQuickAdd(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  const origin = new URL(baseURL ?? page.url()).origin;
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  const families = await page.evaluate(() =>
    [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family),
  );
  expect(families.some((family) => /Figtree/i.test(family))).toBe(true);
  expect(families.some((family) => /Gabarito/i.test(family))).toBe(true);
});

/** Text cut vertically inside `scope` (an element shorter than its own lines). */
function clippedText(scope: ReturnType<Page["locator"]>) {
  return scope.evaluate((root) =>
    [root, ...root.querySelectorAll("*")]
      .filter((element) => {
        if (element.children.length > 0 || (element.textContent ?? "").trim() === "") return false;
        if (element.getBoundingClientRect().width <= 1) return false; // sr-only, by design
        return element.scrollHeight > element.clientHeight + 1 && element.clientHeight > 0;
      })
      .map((element) => element.textContent),
  );
}

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);
const LARGE_TEXT = "html { font-size: 200% !important; }";

test("at 200 % text, rows grow instead of clipping and the book page still fits", async ({
  page,
}) => {
  await signIn(page);
  await waitForTodayReady(page);
  const fixtures = todayFixtures();
  await seedLocal(page, { items: fixtures.items });
  await page.goto("/lists/books");
  await openListTab(page, "reading");
  const reading = row(page, "Veiller sur elle");
  const normal = (await reading.boundingBox())!.height;

  await page.addStyleTag({ content: LARGE_TEXT });
  await expect
    .poll(async () => (await reading.boundingBox())!.height)
    .toBeGreaterThan(normal * 1.4);
  expect(await clippedText(reading)).toEqual([]);
  expect(await pageWidth(page)).toBeLessThanOrEqual(390);

  await page.goto(`/items/${fixtures.reading.id}`);
  await page.addStyleTag({ content: LARGE_TEXT });
  await expect(page.getByTestId("detail-title")).toHaveText("Veiller sur elle");
  expect(await clippedText(page.locator("main"))).toEqual([]);
  expect(await pageWidth(page)).toBeLessThanOrEqual(390);
});

test("at 200 % text, the bottom bar keeps its five slots whole on a small phone", async ({
  page,
}) => {
  await signIn(page);
  await waitForTodayReady(page);
  await page.addStyleTag({ content: LARGE_TEXT });
  const slots = page.getByRole("navigation", { name: t("nav.bottom") }).getByRole("listitem");
  await expect(slots).toHaveCount(5);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    // What a slot draws: its label and its icon's pill, or the + tile.
    const drawn = await slots.evaluateAll((items) =>
      items.map((item) => {
        const parts = [...item.querySelectorAll("a > span, button")];
        const rects = parts.map((part) => part.getBoundingClientRect());
        return {
          name: item.textContent || "+",
          left: Math.min(...rects.map((rect) => rect.left)),
          right: Math.max(...rects.map((rect) => rect.right)),
          cut: parts.some((part) => part.scrollWidth > part.clientWidth + 1),
          target: item.firstElementChild!.getBoundingClientRect().width,
        };
      }),
    );
    let end = 0;
    for (const { name, left, right, cut, target } of drawn) {
      expect(left, `${name} at ${width} px, after its neighbour`).toBeGreaterThanOrEqual(end);
      expect(right, `${name} at ${width} px, on screen`).toBeLessThanOrEqual(width);
      expect(cut, `${name} at ${width} px, cut`).toBe(false);
      expect(target, `${name} at ${width} px, target`).toBeGreaterThanOrEqual(44);
      end = right;
    }
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  }
  await page.getByTestId("nav-slot-pratiques").click();
  await expect(page).toHaveURL(/\/pratiques$/);
});

test("under reduced motion a swipe acts at once, without a slide", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await waitForTodayReady(page);
  const fixtures = todayFixtures();
  await seedLocal(page, { items: fixtures.items });
  await page.goto("/lists/books");
  await openListTab(page, "reading");

  const reading = row(page, "Veiller sur elle");
  const slide = await reading
    .locator("[class*=transition-transform]")
    .first()
    .evaluate((content) => parseFloat(getComputedStyle(content).transitionDuration));
  expect(slide).toBeLessThan(0.001);
  await swipeRow(reading, "right");
  await expect(
    page.getByRole("status").filter({ hasText: "« Veiller sur elle » : Lu" }),
  ).toBeVisible();
  await expect(reading).toHaveCount(0);
});
