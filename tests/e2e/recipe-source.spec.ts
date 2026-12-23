import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItemAndComplete, expectItemFields, setItemFields, signIn } from "./list-helpers";

/** Quick-add takes the title; the cookbook source is set on the page, through « Compléter ». */

test("add recipe with cookbook source and page", async ({ page }) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Crêpes");
  await setItemFields(page, { source: { title: "Grand Livre", page: "42" } });
  await expect(page.getByTestId("edit-settings")).toContainText("Grand Livre, p. 42");
  await page.reload();
  await expectItemFields(page, { source: { title: "Grand Livre", page: "42" } });
});

test("search finds recipes by cookbook title", async ({ page }) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Tarte A");
  await setItemFields(page, { source: { title: "Desserts faciles" } });

  await page.goto("/");
  await addItemAndComplete(page, "recipe", "Tarte B");
  await setItemFields(page, { source: { title: "Desserts faciles" } });

  await page.goto("/search");
  await page.getByPlaceholder(fr["search.placeholder"]).fill("dessert");
  await expect(page.getByRole("link", { name: "Tarte A" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tarte B" })).toBeVisible();
});

test("the author of a shared cookbook stays when another recipe is edited, and clears on purpose", async ({
  page,
}) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Soupe A");
  await setItemFields(page, {
    source: { title: "Potages", author: "Chef Potage", isbn: "9782012345678" },
  });

  await page.goto("/");
  await addItemAndComplete(page, "recipe", "Soupe B");
  await setItemFields(page, { source: { title: "Potages" } });
  await expectItemFields(page, { source: { title: "Potages", author: "Chef Potage" } });

  await page.reload();
  await setItemFields(page, { source: { title: "Potages", page: "12" } });
  await expectItemFields(page, { source: { title: "Potages", page: "12", author: "Chef Potage" } });
  await setItemFields(page, { source: { title: "Potages", author: "" } });

  await page.reload();
  await expectItemFields(page, {
    source: { title: "Potages", page: "12", author: "", isbn: "9782012345678" },
  });
});
