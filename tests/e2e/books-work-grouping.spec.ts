import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";
import { row, seedItems } from "./list-row-helpers";

const t = (key: keyof typeof fr): string => fr[key];

const WORK_ID = "OL45804W";
const ISBN_A = "9782070368228";
const ISBN_B = "9782070612758";

test.describe("books work grouping", () => {
  test("two ISBNs from the same work stay grouped in the list", async ({ page }) => {
    await signIn(page);
    // Two editions saved from the catalogue (same Open Library work) and an unrelated book.
    await seedItems(page, [
      { type: "book", title: "L'Étranger", author: "Camus", isbn: ISBN_A, workId: WORK_ID },
      {
        type: "book",
        title: "L'Étranger (folio)",
        author: "Camus",
        isbn: ISBN_B,
        workId: WORK_ID,
      },
      { type: "book", title: "La Peste", author: "Camus" },
    ]);
    await page.goto("/lists/books");

    await expect(row(page, "L'Étranger")).toBeVisible();
    await expect(row(page, "L'Étranger (folio)")).toBeVisible();
    await expect(row(page, "La Peste")).toBeVisible();

    const editions = page
      .getByRole("listitem")
      .filter({ hasText: t("books.editions.count").replace("{count}", "2") });
    await expect(editions).toHaveCount(1);
    await expect(editions.getByTestId("list-row")).toHaveCount(2);
    await expect(editions.getByRole("link", { name: "La Peste" })).toHaveCount(0);
  });
});
