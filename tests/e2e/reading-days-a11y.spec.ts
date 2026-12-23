import { expect, test, type Locator, type Page } from "@playwright/test";

import { formatWeekdayDateFr } from "../../src/i18n/format";
import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import { undoToast } from "./code-projects-helpers";
import { signIn, t } from "./list-helpers";
import {
  buildItem,
  buildReadingDays,
  parisDateKey,
  seedLocal,
  waitForTodayReady,
} from "./today-helpers";
import { todayLibrary } from "./today-library";

/**
 * 026 T2643 (SC-007): the reading days for every reader. axe (WCAG 2.1 AA, light and dark) on
 * Aujourd'hui, the fiche with its two sheets, the thread and `/books/insights`; names, states and
 * announcements; 44 px targets; and nothing cut or scrolling sideways at 320 px and 200 % text.
 */

test.use({ viewport: { width: 390, height: 844 } });

const LONG =
  "Harry Potter à l'école des sorciers, édition intégrale illustrée et commentée pour les grands enfants";
const ROSE = "Le Nom de la rose";
const SERIES = "Dix pour cent";
/** Words wider than the hero's column in large text. */
const SAGA = "Les Métamorphoses extraordinaires";
const TODAY = parisDateKey();

const fill = (key: Parameters<typeof t>[0], values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    t(key),
  );

const tiles = (page: Page): Locator => page.getByTestId("today-in-progress").getByRole("listitem");
const readButton = (scope: Page | Locator, title: string): Locator =>
  scope.getByRole("button", { name: fill("readingDays.todayA11y", { title }), exact: true });
const sheet = (page: Page): Locator => page.getByTestId("where-are-you");

/** A phone's screen and text size: the root font size, as a phone's large text sets it. */
async function setScreen(page: Page, width: number, percent: number): Promise<void> {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
  await page.evaluate((size) => {
    document.documentElement.style.setProperty("font-size", `${size}%`, "important");
  }, percent);
}

const SCREENS = [
  { width: 320, percent: 100 },
  { width: 390, percent: 200 },
  { width: 320, percent: 200 },
] as const;

/** No horizontal scroll: the screen reflows (WCAG 1.4.10). */
async function expectNoHorizontalScroll(page: Page, where: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, where).toBeLessThanOrEqual(1);
}

/** The element and all it holds are inside the screen's width, and no text of it is cut. */
async function expectWhole(locator: Locator, what: string): Promise<void> {
  const found = await locator.evaluate((element) => {
    const parts = [element, ...element.querySelectorAll("*")];
    const rects = parts.map((part) => part.getBoundingClientRect());
    return {
      left: Math.min(...rects.map((rect) => rect.left)),
      right: Math.max(...rects.map((rect) => rect.right)),
      screen: document.documentElement.clientWidth,
      cut: element.scrollWidth > element.clientWidth + 1,
      height: element.getBoundingClientRect().height,
    };
  });
  expect(found.left, `${what}: left`).toBeGreaterThanOrEqual(-0.5);
  expect(found.right, `${what}: right`).toBeLessThanOrEqual(found.screen + 0.5);
  expect(found.cut, `${what}: cut`).toBe(false);
  expect(found.height, `${what}: height`).toBeGreaterThanOrEqual(43.5);
}

/** Every word of the text is on one line: large text breaks between words, never inside one. */
async function expectWordsWhole(locator: Locator, what: string): Promise<void> {
  const broken = await locator.evaluate((element) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      for (const match of (node.textContent ?? "").matchAll(/\S+/gu)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (lines.size > 1) out.push(match[0]);
      }
    }
    return out;
  });
  expect(broken, `${what}: words cut in two`).toEqual([]);
}

test("Aujourd'hui: axe, names, states and announcements; whole tiles at 320 px and 200 % text", async ({
  page,
}) => {
  test.slow();
  await signIn(page);
  const at = (daysAgo: number) => `${parisDateKey(-daysAgo)}T10:00:00.000Z`;
  const long = buildItem({
    type: "book",
    title: LONG,
    author: "J. K. Rowling",
    status: "reading",
    pagesRead: 180,
    pageCount: 640,
    createdAt: at(1),
  });
  const rose = buildItem({
    type: "book",
    title: ROSE,
    author: "Umberto Eco",
    status: "reading",
    createdAt: at(2),
  });
  const series = buildItem({
    type: "movie",
    title: SERIES,
    status: "in_progress",
    mediaKind: "series",
    nextEpisodeKey: "S2E3",
    createdAt: at(3),
  });
  // The composition in focus sits above the tiles.
  const composition = todayLibrary().musicPracticeCompositions[1]!;
  await seedLocal(page, {
    items: [long, rose, series],
    musicPracticeCompositions: [composition],
    readingDays: await buildReadingDays(rose.id, [{ day: TODAY, page: 212 }]),
  });
  await page.reload();
  await waitForTodayReady(page);
  await expect(page.getByTestId("today-composition-focus")).toBeVisible();
  await expect(page.getByTestId("read-today")).toHaveCount(2);

  // Beside the link, never inside it; the state is told without colour.
  await expect(tiles(page).locator("a button, button a")).toHaveCount(0);
  await expect(readButton(page, LONG)).toHaveAttribute("aria-pressed", "false");
  await expect(readButton(page, ROSE)).toHaveAttribute("aria-pressed", "true");
  await expect(readButton(page, ROSE)).toHaveText(t("readingDays.todayDone"));
  await expect(tiles(page).filter({ hasText: SERIES }).getByRole("button")).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, {
    include: "[data-testid=today-in-progress]",
    // The composition's title (022): its tile's button leads to the same page.
    exclude: ["[data-testid=today-composition-focus-title]"],
  });
  await expectVisibleFocus(page, { include: "[data-testid=today-in-progress]" });

  for (const { width, percent } of SCREENS) {
    const where = `${width} px, ${percent} %`;
    await setScreen(page, width, percent);
    await expectNoHorizontalScroll(page, where);
    for (const [index, tile] of (await tiles(page).all()).entries()) {
      const controls = tile.locator("a:not([data-testid=today-composition-focus-title]), button");
      for (const control of await controls.all()) {
        await expectWhole(control, `${where}, tile ${index + 1}`);
      }
    }
    for (const button of await page.getByTestId("read-today").all()) {
      await expectWordsWhole(button, where);
    }
    await expectWordsWhole(page.getByTestId("today-composition-focus-start"), where);
    await expectNoSeriousA11yViolations(page, { include: "[data-testid=today-in-progress]" });
  }

  // From the keyboard, still at 320 px and 200 %: the mark is announced with the whole title,
  // and its toast leaves the screen readable.
  await readButton(page, LONG).focus();
  await page.keyboard.press("Enter");
  await expect(readButton(page, LONG)).toHaveAttribute("aria-pressed", "true");
  await expect(readButton(page, LONG)).toBeFocused();
  const toast = undoToast(page);
  await expect(toast).toHaveAttribute("aria-live", "polite");
  await expect(toast).toContainText(fill("readingDays.toast.today", { title: LONG }));
  await expectWhole(toast, "toast");
  await expectWhole(toast.getByRole("button", { name: t("action.cancel") }), "« Annuler »");
  expect((await toast.boundingBox())!.height, "toast height").toBeLessThan(640 / 2);

  // « Où en es-tu ? », small then large.
  await page.keyboard.press("Enter");
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("where-are-you-page")).toBeFocused();
  await expect(
    page.getByRole("dialog", { name: t("readingDays.sheet.title"), exact: true }),
  ).toBeVisible();
  const field = page.getByTestId("where-are-you-page");
  await expect(field).toHaveAccessibleName(t("readingDays.sheet.page"));
  await expect(field).toHaveAccessibleDescription(fill("readingDays.sheet.total", { total: 640 }));
  await expectNoHorizontalScroll(page, "sheet at 320 px, 200 %");
  // 028: the toast waits behind the open sheet, its five seconds paused.
  await expect(toast).toHaveCount(1);
  await setScreen(page, 390, 100);
  await field.fill("900");
  await page.getByTestId("where-are-you-save").click();
  await expect(sheet(page).getByRole("alert")).toHaveText(
    fill("readingDays.sheet.tooHigh", { total: 640 }),
  );
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=where-are-you]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=where-are-you]" });
  await expectVisibleFocus(page, { include: "[data-testid=where-are-you]" });
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(readButton(page, LONG)).toBeFocused();
});

test("the fiche: axe on « Jours de lecture », its sheets and the stars; names and announcements; 320 px at 200 %", async ({
  page,
}) => {
  test.slow();
  await signIn(page);
  const finishedOn = parisDateKey(-40);
  const book = buildItem({
    type: "book",
    title: SAGA,
    author: "Umberto Eco",
    status: "read",
    rating: 4,
    finishedOn,
    pageCount: 640,
  });
  const days = Array.from({ length: 12 }, (_, index) => ({
    day: parisDateKey(-1 - 5 * index),
    page: 600 - 40 * index,
  }));
  await seedLocal(page, { items: [book], readingDays: await buildReadingDays(book.id, days) });
  await page.goto(`/items/${book.id}`);
  const section = page.getByRole("region", { name: t("readingDays.section") });
  await expect(section).toBeVisible();
  await expect(page.getByTestId("reading-days-more")).toBeVisible();

  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "[data-testid=reading-days-section]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=detail-hero]" });
  await expectVisibleFocus(page, { include: "[data-testid=reading-days-section]" });
  // Each « Retirer ce jour » names its day.
  await expect(
    section.getByRole("button", {
      name: fill("readingDays.removeA11y", { date: formatWeekdayDateFr(days[0]!.day) }),
    }),
  ).toBeVisible();
  // « Hier » is noted already: pressed, and « Déjà noté. » is announced.
  const yesterday = page.getByTestId("reading-days-yesterday");
  await expect(yesterday).toHaveAttribute("aria-pressed", "true");
  await yesterday.click();
  await expect(section.getByRole("status")).toHaveText(t("readingDays.already"));

  for (const { width, percent } of SCREENS) {
    const where = `fiche, ${width} px, ${percent} %`;
    await setScreen(page, width, percent);
    await expectNoHorizontalScroll(page, where);
    await expectWhole(page.getByTestId("detail-hero"), where);
    // The five stars stay whole, on one line, 44 px each.
    const stars = page.getByTestId("detail-stars").getByRole("radio");
    await expect(stars).toHaveCount(5);
    for (const star of await stars.all()) await expectWhole(star, `${where}, star`);
    const boxes = await stars.evaluateAll((all) => all.map((star) => star.getBoundingClientRect()));
    expect(new Set(boxes.map((box) => box.top)).size, `${where}, stars on one line`).toBe(1);
    expect(Math.min(...boxes.map((box) => box.width)), where).toBeGreaterThanOrEqual(43.5);
    for (const row of await page.getByTestId("reading-day").all()) await expectWhole(row, where);
    await expectNoSeriousA11yViolations(page, { include: "[data-testid=reading-days-section]" });
  }

  // The two sheets, at 320 px and 200 % then as usual.
  for (const [open, testId] of [
    ["reading-days-other", "reading-day-picker"],
    ["read-today", "where-are-you"],
  ] as const) {
    if (open === "read-today") {
      // The button goes with « Lu » (028).
      await expect(page.getByTestId(open)).toHaveCount(0);
      await page
        .getByTestId("detail-status")
        .getByRole("tab", { name: t("status.reading") })
        .click();
      for (const { width, percent } of SCREENS) {
        await setScreen(page, width, percent);
        const where = `the button of the fiche, ${width} px, ${percent} %`;
        await expectWhole(readButton(page, SAGA), where);
        await expectWordsWhole(readButton(page, SAGA), where);
      }
      await page.getByTestId(open).click(); // marks today
      await expect(page.getByTestId(open)).toHaveAttribute("aria-pressed", "true");
      await expect(undoToast(page)).toHaveCount(0, { timeout: 10_000 });
    }
    for (const { width, percent } of [SCREENS[2], { width: 390, percent: 100 }]) {
      await setScreen(page, width, percent);
      await page.getByTestId(open).click();
      await expect(page.getByTestId(testId)).toBeVisible();
      await expectNoHorizontalScroll(page, `${testId}, ${width} px`);
      for (const control of await page.getByTestId(testId).locator("button, input").all()) {
        await expectWhole(control, `${testId}, ${width} px`);
      }
      await expectNoSeriousA11yViolations(page, { include: `[data-testid=${testId}]` });
      await expectTargetsAtLeast44(page, { include: `[data-testid=${testId}]` });
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(testId)).toHaveCount(0);
      await expect(page.getByTestId(open)).toBeFocused();
    }
  }
});

test("the thread and « Statistiques »: axe, whole slim lines, nothing scrolls sideways", async ({
  page,
}) => {
  test.slow();
  await signIn(page);
  const long = buildItem({ type: "book", title: LONG, status: "reading", pageCount: 640 });
  const rose = buildItem({ type: "book", title: ROSE, status: "reading" });
  await seedLocal(page, {
    items: [long, rose],
    readingDays: [
      ...(await buildReadingDays(long.id, [{ day: TODAY, page: 212 }])),
      ...(await buildReadingDays(rose.id, [{ day: TODAY, page: null }])),
    ],
  });

  await page.goto("/souvenirs");
  const lines = page.locator('[data-testid=timeline-entry][data-kind="reading"]');
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: ROSE }).getByRole("link")).toHaveAccessibleName(
    new RegExp(`^${t("memories.timeline.kind.reading")}.*${ROSE}$`),
  );
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "[data-testid=timeline]" });
  for (const { width, percent } of SCREENS) {
    const where = `thread, ${width} px, ${percent} %`;
    await setScreen(page, width, percent);
    await expectNoHorizontalScroll(page, where);
    for (const line of await lines.getByRole("link").all()) await expectWhole(line, where);
    for (const title of [LONG, ROSE]) {
      const box = await lines.getByText(title, { exact: true }).boundingBox();
      expect(box!.width, `${where}, « ${title} »`).toBeGreaterThanOrEqual(100);
    }
    await expectNoSeriousA11yViolations(page, { include: "[data-testid=timeline]" });
  }

  await setScreen(page, 390, 100);
  await page.goto("/books/insights");
  await expect(page.getByTestId("reading-heatmap").locator("[data-active=true]")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  for (const { width, percent } of SCREENS) {
    await setScreen(page, width, percent);
    await expectNoHorizontalScroll(page, `statistics, ${width} px, ${percent} %`);
    await expectNoSeriousA11yViolations(page, { include: "main" });
  }
});
