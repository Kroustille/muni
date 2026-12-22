import { devices, expect, test, type Locator, type Page } from "@playwright/test";

import { signIn } from "./list-helpers";

/**
 * 028 T2820: a text edited where it is read, on the trial page (T2822), whose data stays in memory.
 * The souvenir page takes these over in stage 1 (`direct-edit-souvenir`, `direct-edit-words`), and
 * this spec goes with the trial page (T2832).
 */
test.use({ ...devices["iPhone 13"], defaultBrowserType: undefined });

const TRIAL = "/settings/essai-saisie";
const block = (page: Page, id: string) => page.getByTestId(`trial-${id}`);
const input = (area: Locator) => area.getByTestId("edit-input");
const read = (area: Locator, field: string) =>
  area.locator(`[data-field="${field}"]`).getByTestId("edit-read");
const toast = (page: Page) => page.getByTestId("undo-toast");

async function openTrial(page: Page): Promise<void> {
  await signIn(page);
  await page.goto(TRIAL);
  await expect(block(page, "title")).toBeVisible();
}

/** The middle of `word` on the screen. */
async function pointOf(text: Locator, word: string): Promise<{ x: number; y: number }> {
  await text.scrollIntoViewIfNeeded();
  return text.evaluate((element, wanted) => {
    const node = element.firstChild as Text;
    const at = node.data.indexOf(wanted, Math.floor(node.length / 2)) + 0;
    const start = at === -1 ? node.data.indexOf(wanted) : at;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + wanted.length);
    range.startContainer.parentElement?.scrollIntoView({ block: "nearest" });
    let box = range.getBoundingClientRect();
    window.scrollBy({ top: box.top - 300, behavior: "instant" });
    box = range.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, word);
}

test("a touched title is edited in place, saved by Return, and undone", async ({ page }) => {
  await openTrial(page);
  const area = block(page, "title");
  const title = read(area, "title");
  const before = await title.boundingBox();
  const point = await pointOf(title, "Lea");
  const top = (await title.boundingBox())!.y;
  await page.touchscreen.tap(point.x, point.y);

  await expect(input(area)).toBeFocused();
  const box = (await input(area).boundingBox())!;
  expect(Math.abs(box.y - top)).toBeLessThan(1);
  expect(Math.abs(box.width - before!.width)).toBeLessThan(1);
  // The cursor is in the touched word.
  const caret = await input(area).evaluate((el: HTMLTextAreaElement) => el.selectionStart);
  const value = await input(area).inputValue();
  expect(value.slice(0, caret)).toMatch(/L?e?a?$/u);
  expect(Math.abs(caret - value.indexOf("Lea") - 1.5)).toBeLessThanOrEqual(1.5);
  await expect(page.getByTestId("nav-slot-today")).toBeHidden();

  await input(area).fill("Dîner chez Léa");
  await page.keyboard.press("Enter");
  await expect(input(area)).toHaveCount(0);
  await expect(title).toHaveText("Dîner chez Léa");
  await expect(toast(page)).toContainText("Titre modifié");
  await expect(page.getByTestId("nav-slot-today")).toBeVisible();
  await page.getByTestId("undo-toast-action").tap();
  await expect(title).toHaveText(/^Dîner chez Lea au bord/u);
});

test("opened and left unchanged, nothing is saved; emptied, the title comes back", async ({
  page,
}) => {
  await openTrial(page);
  const area = block(page, "title");
  await read(area, "title").tap();
  await page.keyboard.press("Escape");
  await expect(area.getByTestId("trial-title-result")).toContainText("Rien changé");
  await expect(toast(page)).toHaveCount(0);

  await read(area, "title").tap();
  await input(area).fill("  ");
  await page.keyboard.press("Enter");
  await expect(area.getByTestId("edit-message")).toHaveText(
    "Il faut un titre : l'ancien est revenu.",
  );
  await expect(read(area, "title")).toHaveText(/^Dîner chez Lea/u);
});

test("a long text opens at the touched word, without moving the page", async ({ page }) => {
  await openTrial(page);
  const area = block(page, "long");
  const text = read(area, "body");
  const point = await pointOf(text, "guitare");
  const scroll = await page.evaluate(() => window.scrollY);
  const height = (await text.boundingBox())!.height;
  await page.touchscreen.tap(point.x, point.y);
  await expect(input(area)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  expect(Math.abs((await text.boundingBox())!.height - height)).toBeLessThan(1);
  // Nothing of the words is hidden inside the field.
  expect(
    await input(area).evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(0);
  const around = await input(area).evaluate((el: HTMLTextAreaElement) =>
    el.value.slice(el.selectionStart - 8, el.selectionStart + 8),
  );
  expect(around).toContain("guitare".slice(2, 5));
  await page.keyboard.type("XX");
  await page.keyboard.press("Enter");
  await area.getByTestId("edit-ok").tap();
  await expect(text).toContainText("XX\n");
  await expect(toast(page)).toContainText("Récit modifié");
});

test("the « + » opens its field at once, and comes back when it stays empty", async ({ page }) => {
  await openTrial(page);
  const area = block(page, "add");
  await area.getByTestId("edit-add").tap();
  await expect(input(area)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(area.getByTestId("edit-add")).toBeFocused();
  await area.getByTestId("edit-add").tap();
  await page.keyboard.type("Un bon soir");
  await area.getByTestId("edit-ok").tap();
  await expect(read(area, "body")).toHaveText("Un bon soir");
  await expect(toast(page)).toContainText("Récit ajouté");
});

test("the tap that leaves a text lands on the button, then on the link", async ({ page }) => {
  await openTrial(page);
  const area = block(page, "under");
  await read(area, "body").tap();
  await input(area).fill("Un soir\n\nTrès tard");
  await area.getByTestId("trial-button").tap();
  await expect(area.getByTestId("trial-button")).toHaveText("Appuis : 1");
  await expect(read(area, "body")).toHaveText("Un soir\n\nTrès tard");

  await read(area, "body").tap();
  await input(area).fill("Au retour");
  await area.getByTestId("trial-link").tap();
  await expect(page).toHaveURL(/\/settings$/u);
  await expect(toast(page)).toContainText("Récit modifié");
  await page.goBack();
  await expect(read(block(page, "under"), "body")).toHaveText("Au retour");
});

test("empty ground leaves the text; « Annuler » keeps the other one open", async ({ page }) => {
  await openTrial(page);
  const ground = block(page, "ground");
  await read(ground, "body").tap();
  await page.keyboard.type("!");
  await ground.getByTestId("trial-empty-ground").tap();
  await expect(input(ground)).toHaveCount(0);
  await expect(toast(page)).toContainText("Récit modifié");

  const area = block(page, "toast");
  await read(area, "title").tap();
  await input(area).fill("Autre titre");
  await read(area, "body").tap();
  await expect(input(area)).toBeFocused();
  await expect(toast(page)).toContainText("Titre modifié");
  await page.keyboard.type("encore ");
  await page.getByTestId("undo-toast-action").tap();
  await expect(read(area, "title")).toHaveText(/^Dîner chez Lea/u);
  await expect(input(area)).toBeFocused();
  await expect(input(area)).toHaveValue(/encore/u);
});

test("words typed when the app is killed are found again", async ({ page, context }) => {
  await openTrial(page);
  await read(block(page, "killed"), "body").tap();
  await page.keyboard.type(" avant la fin ");
  // The copy is written at most every 500 ms.
  await page.waitForFunction(() =>
    Object.entries({ ...localStorage }).some(
      ([key, value]) => key.startsWith("muni.unfinished:") && value.includes("avant la fin"),
    ),
  );
  await page.close();
  const next = await context.newPage();
  await next.goto(TRIAL);
  const area = block(next, "killed");
  await expect(area.getByTestId("trial-killed-result")).toContainText("Retrouvé");
  if (await area.getByTestId("edit-found-resume").isVisible())
    await area.getByTestId("edit-found-resume").tap();
  await expect(area.locator("[data-field]")).toContainText("avant la fin");
});

test("over the limit nothing is cut, and the field stays open", async ({ page }) => {
  await openTrial(page);
  const area = block(page, "toast");
  await read(area, "title").tap();
  await input(area).fill("a".repeat(201));
  await read(area, "body").tap();
  await expect(area.getByTestId("edit-message")).toHaveText(
    "Le titre peut compter 200 caractères au plus.",
  );
  await expect(input(area)).toHaveValue("a".repeat(201));
  await area.getByTestId("edit-revert").tap();
  await expect(input(area)).toHaveValue(/^Dîner chez Lea/u);
});

test.describe("with a mouse and a keyboard", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });

  test("selecting opens nothing; Enter opens, Tab leaves and saves", async ({ page }) => {
    await openTrial(page);
    const area = block(page, "toast");
    const title = read(area, "title");
    const box = (await title.boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(input(area)).toHaveCount(0);
    expect(await page.evaluate(() => getSelection()?.toString().length)).toBeGreaterThan(3);

    const button = area.getByRole("button", { name: "Modifier le titre" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(input(area)).toBeFocused();
    await page.keyboard.type(" !");
    await page.keyboard.press("Tab");
    await expect(title).toHaveText(/juillet !$/u);
    await expect(area.getByRole("button", { name: "Modifier le récit" })).toBeFocused();
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  });
});
