import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, signIn } from "./list-helpers";
import { waitForTodayReady } from "./today-helpers";

const suggestionCard = (page: Page) => page.getByTestId("today-suggestion");
const suggestionSubject = (page: Page) =>
  suggestionCard(page).getByTestId("today-suggestion-subject");
const later = (page: Page) =>
  suggestionCard(page).getByRole("button", { name: fr["today.suggestion.later"] });

async function seedStaleBookAndRecipe(page: Page): Promise<void> {
  // signIn lands on Aujourd'hui: let it store today's (empty) snapshot before it is dropped below.
  await waitForTodayReady(page);
  await page.goto("/lists/books");
  await addItem(page, "book", "Livre stale");

  await page.goto("/lists/recipes");
  await addItem(page, "recipe", "Recette stale");

  await page.evaluate(async () => {
    const openReq = indexedDB.open("muni");
    await new Promise<void>((resolve, reject) => {
      openReq.onerror = () => reject(openReq.error);
      openReq.onsuccess = () => {
        const db = openReq.result;
        const tx = db.transaction(["items", "activity_suggestion_snapshot"], "readwrite");
        // signIn lands on Aujourd'hui, which already computed today's (empty)
        // snapshot; drop it so the next visit recomputes with the seeded items.
        tx.objectStore("activity_suggestion_snapshot").clear();
        const store = tx.objectStore("items");
        const oldIso = "2025-06-01T10:00:00.000Z";
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          const item = cursor.value as {
            type: string;
            title: string;
            createdAt: string;
            fieldsUpdatedAt: Record<string, string>;
            status: string | null;
          };
          if (item.title === "Livre stale" && item.type === "book") {
            item.status = "to_read";
            item.createdAt = oldIso;
            item.fieldsUpdatedAt = { ...item.fieldsUpdatedAt, status: oldIso };
            cursor.update(item);
          }
          if (item.title === "Recette stale" && item.type === "recipe") {
            item.createdAt = oldIso;
            item.fieldsUpdatedAt = { ...item.fieldsUpdatedAt };
            cursor.update(item);
          }
          cursor.continue();
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
}

test("shows one of the two daily suggestions on Aujourd'hui", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");

  await expect(suggestionCard(page)).toBeVisible({ timeout: 15_000 });
  await expect(suggestionCard(page)).toContainText(fr["today.suggestion.title"]);
  await expect(suggestionSubject(page)).toHaveCount(1);
  expect(["Livre stale", "Recette stale"]).toContain(await suggestionSubject(page).textContent());
});

test("keeps the same suggestion when revisiting Aujourd'hui the same day", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(suggestionSubject(page)).toHaveCount(1, { timeout: 15_000 });
  const first = await suggestionSubject(page).textContent();
  await page.goto("/lists/books");
  await page.goto("/");
  await expect(suggestionSubject(page)).toHaveText(first ?? "");
});

test("« Plus tard » dismisses the suggestion for today and the other stays after reload", async ({
  page,
}) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(suggestionSubject(page)).toHaveCount(1, { timeout: 15_000 });
  const first = await suggestionSubject(page).textContent();

  await later(page).click();
  await expect(suggestionSubject(page)).not.toHaveText(first ?? "");
  const second = await suggestionSubject(page).textContent();
  await page.reload();
  await expect(suggestionSubject(page)).toHaveText(second ?? "");
});

test("the suggestion's own action opens the item", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(suggestionCard(page)).toBeVisible({ timeout: 15_000 });
  await suggestionCard(page)
    .getByRole("link", {
      name: new RegExp(
        ["open", "start", "cook", "train"]
          .map((key) => fr[`suggestions.action.${key}` as keyof typeof fr])
          .join("|"),
      ),
    })
    .click();
  await expect(page).toHaveURL(/\/items\//);
});
