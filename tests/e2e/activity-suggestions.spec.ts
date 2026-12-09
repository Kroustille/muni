import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, signIn } from "./list-helpers";
import { waitForTodayReady } from "./today-helpers";

const ideaCard = (page: Page) => page.getByTestId("today-idea");
const ideaSubject = (page: Page) => ideaCard(page).getByTestId("today-idea-subject");
const later = (page: Page) => ideaCard(page).getByRole("button", { name: fr["today.idea.later"] });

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

test("shows one of the two daily ideas on Aujourd'hui", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");

  await expect(ideaCard(page)).toBeVisible({ timeout: 15_000 });
  await expect(ideaCard(page)).toContainText(fr["today.idea.title"]);
  await expect(ideaSubject(page)).toHaveCount(1);
  expect(["Livre stale", "Recette stale"]).toContain(await ideaSubject(page).textContent());
});

test("keeps the same idea when revisiting Aujourd'hui the same day", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(ideaSubject(page)).toHaveCount(1, { timeout: 15_000 });
  const first = await ideaSubject(page).textContent();
  await page.goto("/lists/books");
  await page.goto("/");
  await expect(ideaSubject(page)).toHaveText(first ?? "");
});

test("« Plus tard » dismisses the idea for today and the other stays after reload", async ({
  page,
}) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(ideaSubject(page)).toHaveCount(1, { timeout: 15_000 });
  const first = await ideaSubject(page).textContent();

  await later(page).click();
  await expect(ideaSubject(page)).not.toHaveText(first ?? "");
  const second = await ideaSubject(page).textContent();
  await page.reload();
  await expect(ideaSubject(page)).toHaveText(second ?? "");
});

test("the idea's own action opens the item", async ({ page }) => {
  await signIn(page);
  await seedStaleBookAndRecipe(page);
  await page.goto("/");
  await expect(ideaCard(page)).toBeVisible({ timeout: 15_000 });
  await ideaCard(page)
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
