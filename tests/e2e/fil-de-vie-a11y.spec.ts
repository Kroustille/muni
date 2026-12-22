import { expect, test, type Page } from "@playwright/test";

import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import {
  MIXED_MONTH,
  openLife,
  seedCountedDays,
  seedLife,
  seedMixedMonth,
  souvenir,
} from "./fil-de-vie-helpers";
import { signInReady } from "./ideas-helpers";
import { t } from "./list-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 027 T2742 (SC-007): the Fil de vie for every reader. axe (WCAG 2.1 AA, light and dark) on each
 * of its states, 44 px targets, a visible focus, and nothing cut nor scrolling sideways at 320 px
 * and at 200 % text, except the filter chips. The tabs may scroll too (016, « 320 px »).
 */

test.use({ viewport: { width: 390, height: 844 } });

const SCREENS = [
  { width: 320, percent: 100 },
  { width: 390, percent: 200 },
  { width: 320, percent: 200 },
] as const;

/** Rows made to scroll sideways: the filter chips, the hubs' tabs, « Aller à… »'s years. */
const SCROLLERS = [
  "[data-testid=timeline-filters]",
  "nav",
  "[aria-labelledby=timeline-jump-year]",
].join(", ");

/** A phone's screen and text size: the root font size, as a phone's large text sets it. */
async function setScreen(page: Page, width: number, percent: number): Promise<void> {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
  await page.evaluate((size) => {
    document.documentElement.style.setProperty("font-size", `${size}%`, "important");
  }, percent);
}

/**
 * Every text of `scope` is whole: on the screen, inside each box that clips it, no word on two
 * lines (but after a hyphen). The page itself doesn't scroll sideways.
 */
async function expectNothingCut(page: Page, scope: string, where: string): Promise<void> {
  const found = await page.evaluate(
    ({ scope, scrollers }) => {
      const out: string[] = [];
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth + 1)
        out.push(`the page scrolls: ${root.scrollWidth}`);
      const element = document.querySelector(scope);
      if (element === null) return [`nothing matches ${scope}`];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement!;
        const text = (node.textContent ?? "").trim();
        if (text === "" || parent.closest(`${scrollers}, .sr-only, option`) !== null) continue;
        // Lines clamped on purpose (a long note's extract) show an ellipsis.
        if (parent.closest("[class*=line-clamp], .truncate") !== null) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (parent.getBoundingClientRect().width <= 1) continue; // for screen readers only
        const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
        if (rects.length === 0) continue;
        const left = Math.min(...rects.map((rect) => rect.left));
        const right = Math.max(...rects.map((rect) => rect.right));
        if (left < -0.5 || right > root.clientWidth + 0.5) out.push(`« ${text} » off screen`);
        for (let box: Element | null = parent; box && box !== element; box = box.parentElement) {
          const style = getComputedStyle(box);
          if (style.overflowX === "visible" && style.overflowY === "visible") continue;
          const clip = box.getBoundingClientRect();
          // A sheet's body scrolls up and down: only a box that hides cuts there.
          const hides = style.overflowY === "hidden" || style.overflowY === "clip";
          const bottom = hides ? Math.max(...rects.map((rect) => rect.bottom)) : clip.bottom;
          if (left < clip.left - 1 || right > clip.right + 1 || bottom > clip.bottom + 2) {
            out.push(`« ${text} » cut by its box`);
          }
        }
        for (const match of (node.textContent ?? "").matchAll(/[^\s-]+-?/gu)) {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
          if (lines.size > 1) out.push(`« ${match[0]} » on two lines`);
        }
      }
      return out;
    },
    { scope, scrollers: SCROLLERS },
  );
  expect(found, where).toEqual([]);
}

/** At each screen of SC-007, then back to a phone as it comes. */
async function expectReflows(page: Page, scope: string, what: string): Promise<void> {
  for (const { width, percent } of SCREENS) {
    const where = `${what}, ${width} px, ${percent} %`;
    await setScreen(page, width, percent);
    await expectNothingCut(page, scope, where);
  }
  await setScreen(page, 390, 100);
}

/** A past month with every kind of line, and days of the last weeks from 0 to 8 activities. */
async function seedEverything(page: Page): Promise<Readonly<Record<number, string>>> {
  await signInReady(page);
  await seedMixedMonth(page);
  const { days } = await seedCountedDays(page);
  return days;
}

const MONTH = `?period=month&date=${MIXED_MONTH}-31`;

test("this week with a day selected: axe, targets, focus, small screen and large text", async ({
  page,
}) => {
  test.slow();
  const days = await seedEverything(page);
  await openLife(page);
  await expectNoSeriousA11yViolations(page);

  // In large text too, choosing a day moves nothing: its place is kept (FR-011).
  const day = page.locator(`[data-testid=timeline-square][data-date="${days[8]}"]`);
  await setScreen(page, 320, 200);
  const before = await page.getByTestId("timeline-period").boundingBox();
  await day.click();
  await expect(page.getByTestId("timeline-squares-open")).toBeVisible();
  expect(await page.getByTestId("timeline-period").boundingBox()).toEqual(before);
  await setScreen(page, 390, 100);
  await expectNoSeriousA11yViolations(page);
  // The squares are one target together (FR-011).
  await expectTargetsAtLeast44(page, { include: "main" });
  await expectVisibleFocus(page, { include: "main" });
  await day.focus();
  await expect(day).toHaveCSS("outline-style", "solid");
  await expectReflows(page, "main", "this week, a day selected");

  // « Voir ce jour », on a small phone in large text: its lines and « Hier », « Aujourd'hui ».
  await setScreen(page, 320, 200);
  await page.getByTestId("timeline-squares-open").click();
  await expect(page.getByTestId("timeline-period")).toHaveAttribute("data-start", days[8]!);
  await expect(page.getByTestId("timeline-back-to-today")).toBeVisible();
  await expectReflows(page, "main", "a day");
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
});

test("« Mois » and « Année »: « Moments forts », the composition open, a filter on", async ({
  page,
}) => {
  test.slow();
  await seedEverything(page);
  await openLife(page, MONTH);
  await expect(page.getByTestId("timeline-highlight")).toHaveCount(4);
  const composition = page.getByTestId("timeline-composition");
  await composition.locator("summary").click();
  await expect(page.getByTestId("timeline-composition-stages")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  await expectVisibleFocus(page, { include: "[data-testid=timeline-summary]" });
  await expectReflows(page, "main", "a month");

  // A count pressed filters the thread: the chip and the count both say so.
  const films = page.locator("[data-testid=timeline-summary-part][data-kind=movie]");
  await films.click();
  await expect(films).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("timeline-hidden")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  await expectReflows(page, "main", "a month filtered");
  await page.getByTestId("timeline-filter-all").click();

  await openLife(page, `?period=year&date=${MIXED_MONTH}-31`);
  await expect(page.getByTestId("timeline-highlights")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectReflows(page, "main", "a year");

  // A period with nothing, long ago.
  await openLife(page, "?period=month&date=2020-03-15");
  await expect(page.getByTestId("timeline-summary-empty")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectReflows(page, "main", "an empty month");
});

test("« Aller à… »: axe, targets, focus; twelve months at 320 px and 200 % text", async ({
  page,
}) => {
  test.slow();
  await signInReady(page);
  await seedLife(page, {
    souvenirs: [souvenir("Rentrée", "2023-09-01"), souvenir("Aujourd'hui", parisDateKey())],
  });
  await openLife(page);
  await page.getByTestId("timeline-period-label").click();
  const sheet = "[data-testid=timeline-jump-sheet]";
  await expect(page.locator(sheet)).toBeVisible();
  await page.getByTestId("timeline-jump-year-2025").click();
  await expectNoSeriousA11yViolations(page, { include: sheet });
  await expectTargetsAtLeast44(page, { include: sheet });
  await expectVisibleFocus(page, { include: sheet });
  await expectReflows(page, sheet, "« Aller à… »");
  await page.keyboard.press("Escape");
  await expect(page.locator(sheet)).toHaveCount(0);
  await expect(page.getByTestId("timeline-period-label")).toBeFocused();
});

test("the empty account: axe, targets, small screen and large text", async ({ page }) => {
  await signInReady(page);
  await page.goto("/souvenirs");
  await expect(page.getByTestId("memories-timeline-empty")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  await expectReflows(page, "main", "the empty account");
});

test("data that cannot be read: said as such, never « new account », and « Réessayer » brings it back", async ({
  page,
}) => {
  await signInReady(page);
  await seedLife(page, { souvenirs: [souvenir("Carnaval de Nantes", parisDateKey(-1))] });
  // The device refuses every read of the souvenirs, until told otherwise.
  await page.addInitScript(() => {
    const open = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, ...rest) {
      const names = typeof stores === "string" ? [stores] : [...stores];
      if (localStorage.getItem("e2e:unreadable") !== null && names.includes("souvenirs")) {
        throw new DOMException("The souvenirs cannot be read", "UnknownError");
      }
      return open.call(this, names, ...rest);
    };
  });
  await page.evaluate(() => localStorage.setItem("e2e:unreadable", "1"));
  await page.goto("/souvenirs");
  await expect(page.getByTestId("memories-timeline-unavailable")).toHaveText(
    t("memories.timeline.unavailable"),
  );
  await expect(page.getByTestId("memories-timeline-empty")).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  await expectReflows(page, "main", "unavailable");

  await page.evaluate(() => localStorage.removeItem("e2e:unreadable"));
  await page.getByRole("button", { name: t("memories.timeline.retry") }).click();
  await expect(page.getByTestId("timeline-entry")).toContainText("Carnaval de Nantes");
});

test("at 768 px, beside the sidebar, the twelve months scroll and open on today", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signInReady(page);
  await seedCountedDays(page);
  await openLife(page);
  await expect(page.getByRole("complementary", { name: t("nav.sidebar") })).toBeVisible();
  const squares = page.getByTestId("timeline-square");
  await expect(squares).toHaveCount(365);
  const scroller = page.getByTestId("timeline-squares").locator("..");
  const scroll = () =>
    scroller.evaluate(({ scrollLeft, scrollWidth, clientWidth }) => ({
      scrolls: scrollWidth > clientWidth + 1,
      toTheEnd: scrollLeft + clientWidth >= scrollWidth - 1,
    }));
  await expect.poll(scroll).toEqual({ scrolls: true, toTheEnd: true });
  await expect(
    page.locator(`[data-testid=timeline-square][data-date="${parisDateKey()}"]`),
  ).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await expectNoSeriousA11yViolations(page);
});
