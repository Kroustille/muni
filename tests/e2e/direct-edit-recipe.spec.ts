import { expect, test, type Locator, type Page } from "@playwright/test";

import type { Cookbook } from "../../src/domain/cookbook";
import type { Item } from "../../src/domain/item";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldNames,
  leaveField,
  openField,
  outboxIds,
  seedBareRecipe,
  seedCookbook,
  seedFullRecipe,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { locators } from "./list-helpers";

/**
 * 028 stage 3 (T2872): a recipe is read at the stove and changed where it is read. Its lines one by
 * one, its ouvrage in a small sheet, each change with an « Annuler » that gives the exact value back.
 */

const box = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"][data-pattern]`).filter({ visible: true });
const lines = (page: Page, field: "ingredients" | "steps") =>
  box(page, field).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const addOf = (page: Page, field: string) => page.locator(`[data-add="${field}"]`);
const addRow = (page: Page, field: "ingredients" | "steps") =>
  box(page, field).getByTestId("edit-add-row");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const sheet = (page: Page) => page.getByTestId("recipe-source-sheet");
const close = (page: Page) => sheet(page).getByRole("button", { name: t("action.close") });
const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;
const storedBook = async (page: Page, id: string) =>
  (await storedRow<Cookbook>(page, "cookbooks", id))!;

async function openRecipe(page: Page, recipe: Item): Promise<void> {
  await page.goto(`/items/${recipe.id}`);
  await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(recipe.title);
}

async function openOffline(page: Page, recipe: Item): Promise<void> {
  await openRecipe(page, recipe);
  await expect(page.getByTestId("detail-linked")).toBeVisible();
  await page.context().setOffline(true);
}

async function undoing(page: Page, message: string): Promise<void> {
  await expect(toast(page)).toContainText(message);
  await undo(page).click();
  await expect(undo(page)).toHaveCount(0);
}

/** As a list copied from a web page. */
const paste = (target: Locator, text: string) =>
  target.evaluate((element, words) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", words);
    element.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);

test.describe.configure({ mode: "parallel" });

test.describe("on a phone", () => {
  test.use(PHONE);

  test("a full recipe reads like a page, and its title is changed there", async ({ page }) => {
    await signInReady(page);
    const { recipe } = await seedFullRecipe(page);
    await openRecipe(page, recipe);
    await expect(lines(page, "ingredients")).toHaveText(["250 gfarine", "3œufs", "sel"]);
    await expect(lines(page, "steps")).toHaveText(recipe.steps!);
    await expect(box(page, "notes")).toContainText(recipe.notes!);
    await expect(page.getByTestId("edit-settings")).toContainText("Grand Livre, p. 42");
    await expect(page.getByTestId("detail-edit")).toHaveCount(0);
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
    expect((await fieldNames(page)).fields).toEqual([
      "title",
      "ingredients",
      "steps",
      "notes",
      "source",
    ]);

    await typeInField(page, "title", "Crêpes fines");
    await leaveField(page, "enter");
    await undoing(page, t("edit.saved.title"));
    expect((await stored(page, recipe.id)).title).toBe("Crêpes");
  });

  test("offline, an ingredient touched on its name, changed, emptied, and back at its place", async ({
    page,
  }) => {
    await signInReady(page);
    const { recipe } = await seedFullRecipe(page);
    await openOffline(page, recipe);
    const before = recipe.ingredients;
    const ingredients = async () => (await stored(page, recipe.id)).ingredients;

    await lines(page, "ingredients").first().getByText("farine").tap();
    await expect(input(page)).toHaveCount(2);
    await expect(input(page).nth(1)).toBeFocused();
    await input(page).nth(1).fill("farine de blé");
    // From the name to the quantity, nothing is saved yet.
    await input(page).first().tap();
    await input(page).first().fill("300 g");
    expect(await outboxIds(page, "outbox")).toEqual([]);
    await leaveField(page, "tap");
    await expect(input(page)).toHaveCount(0);
    expect((await ingredients())![0]).toEqual({ quantity: "300 g", name: "farine de blé" });
    await undoing(page, t("recipe.edit.saved.ingredient"));
    expect(await ingredients()).toEqual(before);

    await lines(page, "ingredients").nth(1).getByText("œufs").tap();
    await input(page).first().fill("");
    await input(page).nth(1).fill("");
    await leaveField(page, "tap");
    await expect(lines(page, "ingredients")).toHaveText(["250 gfarine", "sel"]);
    await undoing(page, t("recipe.edit.removed.ingredient"));
    await expect(lines(page, "ingredients")).toHaveText(["250 gfarine", "3œufs", "sel"]);
    expect(await ingredients()).toEqual(before);

    await page.reload();
    await expect(lines(page, "ingredients")).toHaveCount(3);
  });

  test("from a bare page, offline: Return saves a line and opens the next, then the « + » comes back", async ({
    page,
  }) => {
    await signInReady(page);
    const recipe = await seedBareRecipe(page);
    await openOffline(page, recipe);
    await expect(page.getByTestId("edit-settings")).toHaveCount(0);
    expect(await fieldNames(page)).toEqual({
      fields: ["title"],
      adds: ["ingredients", "steps", "notes", "source"],
    });

    await addOf(page, "ingredients").tap();
    await expect(input(page).first()).toBeFocused();
    await page.keyboard.type("250 g");
    await page.keyboard.press("Tab");
    await page.keyboard.type("farine");
    await page.keyboard.press("Enter");
    await expect(lines(page, "ingredients")).toHaveText(["250 gfarine"]);
    await expect(input(page).first()).toBeFocused();
    await input(page).nth(1).fill("sel");
    await page.keyboard.press("Enter");
    await expect(lines(page, "ingredients")).toHaveCount(2);
    // Return on an empty line ends the list.
    await page.keyboard.press("Enter");
    await expect(input(page)).toHaveCount(0);
    expect((await stored(page, recipe.id)).ingredients).toEqual([
      { quantity: "250 g", name: "farine" },
      { quantity: "", name: "sel" },
    ]);

    await addOf(page, "steps").tap();
    await page.keyboard.type("Mélanger");
    await page.keyboard.press("Enter");
    await expect(lines(page, "steps")).toHaveText(["Mélanger"]);
    await page.keyboard.type("Cuire");
    await leaveField(page, "tap");
    await expect(lines(page, "steps")).toHaveText(["Mélanger", "Cuire"]);
    await undoing(page, t("recipe.edit.added.step"));
    await expect(lines(page, "steps")).toHaveText(["Mélanger"]);
    await lines(page, "steps").first().tap();
    await input(page).fill("");
    await leaveField(page, "tap");
    await expect(addOf(page, "steps")).toBeVisible();
    expect((await stored(page, recipe.id)).steps).toBeNull();

    await addOf(page, "notes").tap();
    await page.keyboard.type("Meilleur le lendemain.");
    await leaveField(page, "ok");
    await expect(box(page, "notes")).toContainText("Meilleur le lendemain.");
    await undoing(page, t("recipe.edit.added.notes"));
    await expect(addOf(page, "notes")).toBeVisible();
  });

  test("several lines pasted at once make as many lines, undone together", async ({ page }) => {
    await signInReady(page);
    const { recipe } = await seedFullRecipe(page);
    await openOffline(page, recipe);

    await addRow(page, "ingredients").tap();
    await paste(
      input(page).first(),
      "50 cl de lait\n\n2 c. à soupe d'huile\r\nune pincée de sucre",
    );
    await expect(input(page)).toHaveCount(0);
    await expect(lines(page, "ingredients")).toHaveCount(6);
    expect((await stored(page, recipe.id)).ingredients!.slice(3)).toEqual([
      { quantity: "50 cl", name: "lait" },
      { quantity: "2", name: "c. à soupe d'huile" },
      { quantity: "", name: "une pincée de sucre" },
    ]);
    await undoing(page, t("recipe.edit.added.ingredients_other").replace("{count}", "3"));
    await expect(lines(page, "ingredients")).toHaveCount(3);
    expect((await stored(page, recipe.id)).ingredients).toEqual(recipe.ingredients);

    await addRow(page, "steps").tap();
    await paste(input(page), "Beurrer la poêle.\nServir chaud.");
    await expect(lines(page, "steps")).toHaveText([
      ...recipe.steps!,
      "Beurrer la poêle.",
      "Servir chaud.",
    ]);
    await undoing(page, t("recipe.edit.added.steps_other").replace("{count}", "2"));
    expect((await stored(page, recipe.id)).steps).toEqual(recipe.steps);
  });

  test("at the stove: a finger that scrolls on the recipe opens nothing", async ({ page }) => {
    await signInReady(page);
    const steps = Array.from({ length: 20 }, (_, n) => `Étape longue à lire, numéro ${n + 1}.`);
    const { recipe } = await seedFullRecipe(page, { steps });
    await openRecipe(page, recipe);
    const { x, y } = (await lines(page, "steps").first().boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: x + 60, y: at }],
      });
    await send("touchStart", y + 20);
    for (let step = 1; step <= 8; step += 1) await send("touchMove", y + 20 - step * 20);
    await send("touchEnd", y - 140);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await expect(input(page)).toHaveCount(0);
  });

  test("a new ouvrage and its page, undone at once: it stays among the ouvrages", async ({
    page,
  }) => {
    await signInReady(page);
    const recipe = await seedBareRecipe(page);
    await openOffline(page, recipe);

    // What is searched is never saved.
    await addOf(page, "source").tap();
    await sheet(page).getByTestId("recipe-source-search").fill("Dess");
    await close(page).tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(toast(page)).toHaveCount(0);
    expect(await outboxIds(page, "outbox")).toEqual([]);

    await addOf(page, "source").tap();
    await sheet(page).getByTestId("recipe-source-search").fill("Desserts faciles");
    await sheet(page).getByTestId("recipe-source-create").tap();
    await expect(sheet(page).getByTestId("recipe-source-chosen")).toHaveText("Desserts faciles");
    await sheet(page).getByTestId("recipe-source-page").fill("12");
    await sheet(page).getByTestId("recipe-source-author").fill("Marie");
    // Closed straight from the field: its words are saved.
    await close(page).tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(box(page, "source")).toHaveText(/Desserts faciles, p\. 12/u);
    const { cookbookId } = await stored(page, recipe.id);
    await expect.poll(async () => (await storedBook(page, cookbookId!)).author).toBe("Marie");

    await undoing(page, t("recipe.edit.added.source"));
    await expect(addOf(page, "source")).toBeVisible();
    expect(await stored(page, recipe.id)).toMatchObject({ cookbookId: null, sourcePage: null });
    await addOf(page, "source").tap();
    // Without the author typed with it, which was undone too.
    await expect(sheet(page).getByTestId("recipe-source-option")).toHaveText("Desserts faciles");
  });

  test("another ouvrage, what it shares, then « Retirer »: each put back as it was", async ({
    page,
  }) => {
    await signInReady(page);
    const { recipe, cookbook } = await seedFullRecipe(page);
    const other = await seedCookbook(page, "Desserts faciles", { author: "Marie" });
    await openOffline(page, recipe);
    const source = async () => {
      const { cookbookId, sourcePage } = await stored(page, recipe.id);
      return [cookbookId, sourcePage];
    };

    await openField(page, "source");
    await expect(sheet(page).getByTestId("recipe-source-shared")).toContainText(
      t("recipe.source.shared"),
    );
    await sheet(page).getByRole("button", { name: other.title }).tap();
    await expect(sheet(page).getByTestId("recipe-source-author")).toHaveValue("Marie");
    await sheet(page).getByTestId("recipe-source-author").fill("Marie L.");
    await sheet(page).getByTestId("recipe-source-page").fill("7");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(box(page, "source")).toHaveText(/Desserts faciles, p\. 7/u);
    await undoing(page, t("recipe.edit.saved.source"));
    await expect(box(page, "source")).toHaveText(/Grand Livre, p\. 42/u);
    expect(await source()).toEqual([cookbook.id, "42"]);
    expect((await storedBook(page, other.id)).author).toBe("Marie");
    // Never touched, so never written.
    expect(await storedBook(page, cookbook.id)).toEqual(cookbook);

    await openField(page, "source");
    await sheet(page).getByTestId("recipe-source-remove").tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(addOf(page, "source")).toBeVisible();
    expect(await source()).toEqual([null, null]);
    await undoing(page, t("recipe.edit.removed.source"));
    expect(await source()).toEqual([cookbook.id, "42"]);
  });

  test("a page too long for its field keeps the sheet open, and says so", async ({ page }) => {
    await signInReady(page);
    const { recipe } = await seedFullRecipe(page);
    await openRecipe(page, recipe);
    await openField(page, "source");
    const field = sheet(page).getByTestId("recipe-source-page");
    await field.fill("4".repeat(101));
    await close(page).tap();
    await expect(field).toBeFocused();
    await expect(sheet(page).getByRole("alert")).toContainText("100");
    await field.fill("43");
    await close(page).tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(page, recipe.id)).sourcePage).toBe("43");
  });

  test("« Cuisiné » and « Supprimer » as before", async ({ page }) => {
    await signInReady(page);
    const recipe = await seedBareRecipe(page);
    await openRecipe(page, recipe);
    await page.getByRole("button", { name: t("recipe.cooked.action"), exact: true }).tap();
    await expect(page.getByTestId("detail-status-chip")).toBeVisible();
    await page.getByTestId("detail-delete").tap();
    await expect(page).toHaveURL(/\/lists\/recipes$/u);
    await undo(page).tap();
    await expect.poll(async () => (await stored(page, recipe.id)).deletedAt).toBeNull();
  });
});

const LONG = {
  title: "Rétrospective gastronomique bourguignonne, ou l'extraordinaire velouté de Châteauneuf",
  ingredients: [
    { quantity: "2 cuillères à soupe", name: "huile d'olive extraordinairement parfumée" },
    { quantity: "", name: "sel" },
  ],
  steps: ["Mélanger délicatement, puis laisser reposer une heure au réfrigérateur.", "Cuire."],
};

test.describe("accessible", () => {
  test.describe("on a phone", () => {
    test.use(PHONE);

    test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
      test.slow();
      await signInReady(page);
      const check = async (where: string) => {
        await test.step(where, async () => {
          await expectNoSeriousA11yViolations(page);
          await expectTargets(page);
          if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
        });
      };
      await openRecipe(page, await seedBareRecipe(page));
      await check("bare, with the hint and the « + » line");
      await openField(page, "source");
      await check("ouvrage sheet, none yet");
      await close(page).tap();
      const { recipe } = await seedFullRecipe(page);
      await openRecipe(page, recipe);
      await check("full");
      await openField(page, "ingredients");
      await check("ingredient open");
      await openField(page, "steps");
      await check("step open");
      await typeInField(page, "notes", "À refaire.");
      await check("notes open");
      await leaveField(page, "ok");
      await expect(toast(page)).toBeVisible();
      await openField(page, "source");
      await check("ouvrage sheet");
      await sheet(page).getByTestId("recipe-source-search").fill("Autre");
      await check("a new ouvrage offered");
    });

    for (const [width, percent] of [
      [320, 100],
      [390, 200],
      [320, 200],
    ] as const) {
      test(`nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
        page,
      }) => {
        test.slow();
        await signInReady(page);
        const check = async (where: string) => {
          await expectWhole(page, where);
          if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
        };
        await openRecipe(page, await seedBareRecipe(page, "Velouté bourguignon"));
        await setScreen(page, width, percent);
        await check("bare");
        const { recipe } = await seedFullRecipe(page, LONG);
        await openRecipe(page, recipe);
        await setScreen(page, width, percent);
        await expect(box(page, "source")).toBeVisible();
        await check("full");
        for (const name of ["title", "ingredients", "steps", "notes"]) {
          await openField(page, name);
          await check(`${name} open`);
          await leaveField(page, "escape");
          await expect(input(page)).toHaveCount(0);
        }
        await openField(page, "source");
        await expect(sheet(page).getByTestId("recipe-source-isbn")).toBeVisible();
        await expectWhole(page, "ouvrage sheet");
      });
    }
  });

  test.describe("on a computer", () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    const PANEL = "main aside";

    test("in the split panel: read, changed, nothing cut, then « Ouvrir la fiche »", async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const { recipe } = await seedFullRecipe(page, LONG);
      await page.goto("/lists/recipes");
      await locators.itemLink(page, recipe.title).first().click();
      const panel = page.getByRole("complementary", { name: t("item.detailPanel") });
      await expect(panel.getByRole("heading", { level: 2 }).first()).toHaveText(recipe.title);
      await expect(box(page, "source")).toBeVisible();
      await expectWhole(page, "panel", PANEL);
      await expectApart(page, "panel", PANEL);
      await expectTargets(page, PANEL);
      await openField(page, "ingredients");
      await expectWhole(page, "ingredient open", PANEL);
      await expectNoSeriousA11yViolations(page);
      await leaveField(page, "escape");
      await openField(page, "steps");
      await expectWhole(page, "step open", PANEL);
      await page.keyboard.type(" Bien.");
      await leaveField(page, "escape");
      await expect(toast(page)).toContainText(t("recipe.edit.saved.step"));

      await typeInField(page, "title", "Velouté");
      await leaveField(page, "enter");
      await expect(locators.itemLink(page, "Velouté").first()).toBeVisible();
      await page.getByTestId("detail-open-page").click();
      await expect(page).toHaveURL(new RegExp(`/items/${recipe.id}$`, "u"));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Velouté");
    });

    test("with the keyboard alone: a line, a step, the ouvrage, each found and undone", async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const { recipe, cookbook } = await seedFullRecipe(page);
      await seedCookbook(page, "Desserts faciles");
      await openRecipe(page, recipe);
      await expect(box(page, "source")).toBeVisible();
      const values = async () => ({ ...(await stored(page, recipe.id)), fieldsUpdatedAt: null });
      const before = await values();
      const change = async (from: string, keys: () => Promise<void>, back = from) => {
        await test.step(from, async () => {
          await tabTo(page, from);
          await page.keyboard.press("Enter");
          await keys();
          await expectFocusOn(page, back);
          await expect(undo(page)).toBeVisible();
          expect(await values()).not.toEqual(before);
          await tabTo(page, "[data-testid=undo-toast-action]");
          await page.keyboard.press("Enter");
          await expect.poll(values).toEqual(before);
          await expect(toast(page)).toHaveCount(0);
        });
      };
      const typing = (words: string) => async () => {
        await expect(input(page).first()).toBeFocused();
        await page.keyboard.type(words);
        await page.keyboard.press("Escape");
      };
      await change(button("ingredients:0"), typing(" environ"));
      await change(button("steps:1"), typing(" Ou deux."));
      await change(
        "[data-field=steps] [data-testid=edit-add-row]",
        typing("Servir."),
        "[data-field=steps] [data-testid=edit-add-row]",
      );
      await change(button("notes"), typing(" Encore !"));
      await change(button("source"), async () => {
        await tabTo(page, "dialog [data-testid=recipe-source-option][aria-pressed=false]");
        await page.keyboard.press("Enter");
        await expect(sheet(page).getByTestId("recipe-source-chosen")).toHaveText(
          "Desserts faciles",
        );
        await page.keyboard.press("Escape");
      });
      await change(
        button("source"),
        async () => {
          await tabTo(page, "dialog [data-testid=recipe-source-remove]");
          await page.keyboard.press("Enter");
        },
        add("source"),
      );
      expect((await storedBook(page, cookbook.id)).author).toBe("Paul Bocuse");

      const bare = await seedBareRecipe(page);
      await openRecipe(page, bare);
      for (const name of ["ingredients", "steps", "notes", "source"]) {
        await tabTo(page, add(name));
        await page.keyboard.press("Enter");
        await expect(
          page.getByRole("dialog").or(page.locator("[data-open]")).first(),
        ).toBeVisible();
        await page.keyboard.press("Escape");
        await expectFocusOn(page, add(name));
      }
      await expect(toast(page)).toHaveCount(0);
    });

    test("the focus is always seen", async ({ page }) => {
      await signInReady(page);
      const { recipe } = await seedFullRecipe(page);
      await openRecipe(page, recipe);
      await expect(box(page, "source")).toBeVisible();
      await expectVisibleFocus(page, { include: "main" });
    });
  });
});
