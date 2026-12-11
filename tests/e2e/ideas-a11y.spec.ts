import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signInReady } from "./ideas-helpers";
import { closeQuickAdd, quickAdd, t } from "./list-helpers";
import { openListTab } from "./list-row-helpers";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/**
 * 021 SC-012: axe (WCAG 2.1 AA, light and dark) on the Idées list, the idea page, quick add on
 * « Idée » and Aujourd'hui with the card; 44 px targets, 16 px text areas, keyboard order.
 */

test.use({ viewport: { width: 390, height: 844 } });

function idea(text: string, age: number, status: "open" | "realized" | "archived" = "open") {
  const createdAt = `${parisDateKey(-age)}T10:00:00.000Z`;
  return buildItem(
    { type: "idea", title: text.split("\n")[0]!, notes: text, status, createdAt },
    { title: createdAt, notes: createdAt, status: createdAt },
  );
}

async function expectTarget(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, (await locator.getAttribute("data-testid")) ?? "target").not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

async function fontSize(locator: Locator): Promise<number> {
  return locator.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
}

/** The element focused after one more Tab. */
async function tabTo(page: Page): Promise<string | null> {
  await page.keyboard.press("Tab");
  return page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);
}

test("Idées screens pass axe in light and dark, with 44 px targets and 16 px text areas", async ({
  page,
}) => {
  await signInReady(page);
  await waitForTodayReady(page);
  const old = idea("Essayer la randonnée du lac\nen partant tôt", 40);
  await seedLocal(page, {
    items: [
      old,
      idea("Repeindre le banc en bleu", 2),
      idea("Herbier du jardin", 50, "realized"),
      idea("Cours de poterie", 60, "archived"),
    ],
  });

  // Aujourd'hui with the capture wrapper and the card.
  await page.reload();
  await waitForTodayReady(page);
  const card = page.getByTestId("today-idea-resurfacing");
  await expect(card).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  for (const id of ["realize", "archive", "later"]) {
    await expectTarget(card.getByTestId(`today-idea-resurfacing-${id}`));
  }
  await expectTarget(page.getByTestId("today-capture-idea"));

  // Keyboard: the capture field, then its « Idée » shortcut; the card's text, then its answers.
  await page.getByTestId("today-capture").focus();
  expect(await tabTo(page)).toBe("today-capture-idea");
  await card.getByTestId("today-idea-resurfacing-text").focus();
  expect(await tabTo(page)).toBe("today-idea-resurfacing-realize");
  expect(await tabTo(page)).toBe("today-idea-resurfacing-archive");
  expect(await tabTo(page)).toBe("today-idea-resurfacing-later");

  // Quick add on « Idée » with a multi-line text.
  await page.getByTestId("today-capture-idea").click();
  await quickAdd.input(page).fill("Une idée\nsur deux lignes");
  expect(await fontSize(quickAdd.input(page))).toBeGreaterThanOrEqual(16);
  await expectNoSeriousA11yViolations(page, { include: '[data-testid="quick-add-sheet"]' });
  await closeQuickAdd(page);

  // The list, each tab.
  await page.goto("/lists/ideas");
  for (const tab of ["open", "realized", "archived"] as const) {
    await openListTab(page, tab);
    await expect(page.locator("main li").first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }

  // The idea page, read then edit.
  await page.goto(`/items/${old.id}`);
  await expect(page.getByTestId("idea-text")).toBeVisible();
  await expectTarget(page.getByTestId("idea-realize"));
  await expectNoSeriousA11yViolations(page);
  await page.goto(`/items/${old.id}?edit=1`);
  const editor = page.getByTestId("idea-edit-text");
  await expect(editor).toBeVisible();
  expect(await fontSize(editor)).toBeGreaterThanOrEqual(16);
  await expect(editor).toHaveAccessibleName(t("ideas.edit.label"));
  await expectNoSeriousA11yViolations(page);
});
