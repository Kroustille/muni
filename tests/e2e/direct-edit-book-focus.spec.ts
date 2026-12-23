import { expect, test, type Locator, type Page } from "@playwright/test";

import { signInReady, t } from "./code-projects-helpers";
import {
  fieldBox,
  leaveField,
  seedBareBook,
  seedFullBook,
  seedPerson,
} from "./direct-edit-helpers";

/**
 * 028 FR-031 (T2863): by keyboard, the focus never falls on nothing. A field that closes gives it
 * back to its own button; filled or emptied, to what took the place of the one pressed.
 */
test.use({ viewport: { width: 1280, height: 900 } });

const button = (page: Page, field: string) => fieldBox(page, field).getByTestId("edit-open");
const add = (page: Page, field: string) => page.locator(`[data-add="${field}"]`);
const input = (page: Page, field: string) => fieldBox(page, field).getByTestId("edit-input");
const sheet = (page: Page) => page.getByTestId("person-sheet");
const person = (page: Page, name: string) =>
  sheet(page).getByTestId("person-sheet-option").filter({ hasText: name });

async function pressEnter(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press("Enter");
}

test("texts, tags, series and choices give the focus back to their button", async ({ page }) => {
  await signInReady(page);
  const { book, quote } = await seedFullBook(page);
  await page.goto(`/items/${book.id}`);

  for (const field of ["title", "author", "notes", "tags", "series", `quote:${quote.id}`]) {
    await test.step(field, async () => {
      // Read and left, then changed: the same button both times.
      for (const typed of ["", "Vu d'ici"]) {
        await pressEnter(page, button(page, field));
        await expect(input(page, field).first()).toBeFocused();
        await page.keyboard.type(typed);
        await leaveField(page, "escape");
        await expect(input(page, field)).toHaveCount(0);
        await expect(button(page, field)).toBeFocused();
      }
      await expect(page.getByTestId("undo-toast")).toBeVisible();
    });
  }
  for (const [field, value] of [
    ["mood", "sombre"],
    ["pace", "lent"],
  ] as const) {
    await test.step(field, async () => {
      await pressEnter(page, button(page, field));
      await pressEnter(page, fieldBox(page, field).locator(`[data-value="${value}"]`));
      await expect(button(page, field)).toBeFocused();
      await pressEnter(page, button(page, field));
      await leaveField(page, "escape");
      await expect(button(page, field)).toBeFocused();
    });
  }

  // Deleted: the citation has no button any more.
  await pressEnter(page, button(page, `quote:${quote.id}`));
  await pressEnter(page, page.getByTestId("edit-remove"));
  await expect(fieldBox(page, `quote:${quote.id}`)).toHaveCount(0);
  await expect(page.getByTestId("detail-add-quote")).toBeFocused();
});

test("a sheet, and « Je l'ai », leave the focus on what the page shows now", async ({ page }) => {
  await signInReady(page);
  await seedBareBook(page, "Vol de nuit");
  const { book, recommender, borrower } = await seedFullBook(page);
  await page.goto(`/items/${book.id}`);

  // Closed without a choice, then with one.
  for (const field of ["recommendedBy", "loan"]) {
    await pressEnter(page, button(page, field));
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(button(page, field)).toBeFocused();
  }
  await pressEnter(page, button(page, "recommendedBy"));
  await pressEnter(page, person(page, borrower.name));
  await expect(sheet(page)).toHaveCount(0);
  await expect(button(page, "recommendedBy")).toBeFocused();
  await pressEnter(page, button(page, "loan"));
  await pressEnter(page, person(page, recommender.name));
  await expect(person(page, recommender.name)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(button(page, "loan")).toBeFocused();
  const edition = fieldBox(page, "edition").getByTestId("edit-change");
  await pressEnter(page, edition);
  await pressEnter(page, page.getByRole("dialog").getByRole("button", { name: "Vol de nuit" }));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(edition).toBeFocused();

  // The finish day, on its chip: closed, chosen, then typed.
  const days = page.getByTestId("date-sheet");
  for (const answer of [null, "yesterday", "unknown"]) {
    await pressEnter(page, button(page, "finishedOn"));
    if (answer === null) await page.keyboard.press("Escape");
    else await pressEnter(page, days.getByTestId(`date-sheet-${answer}`));
    await expect(days).toHaveCount(0);
    await expect(button(page, "finishedOn")).toBeFocused();
  }
  await pressEnter(page, button(page, "finishedOn"));
  await pressEnter(page, days.getByTestId("date-sheet-other"));
  await days.getByTestId("date-sheet-input").fill("2019-03-12");
  await page.keyboard.press("Enter");
  await expect(days).toHaveCount(0);
  await expect(page.getByTestId("detail-status-chip")).toContainText("12 mars 2019");
  await expect(button(page, "finishedOn")).toBeFocused();

  // Emptied: the « + » that came instead.
  await pressEnter(page, button(page, "recommendedBy"));
  await pressEnter(page, sheet(page).getByTestId("person-sheet-remove"));
  await expect(add(page, "recommendedBy")).toBeFocused();
  await pressEnter(page, button(page, "loan"));
  await pressEnter(page, sheet(page).getByTestId("loan-sheet-return"));
  await expect(add(page, "loan")).toBeFocused();
  await pressEnter(page, page.getByTestId("detail-got-it"));
  await expect(page.getByTestId("detail-not-owned")).toHaveCount(0);
  await expect(add(page, "notOwned")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("detail-got-it")).toBeFocused();
});

test("each « + » leaves the focus on the field it filled, or stays where it was", async ({
  page,
}) => {
  await signInReady(page);
  await seedPerson(page, "Camille");
  const book = await seedBareBook(page);
  await page.goto(`/items/${book.id}`);
  await pressEnter(page, page.getByTestId("edit-add-more"));
  // The first of those just unfolded.
  await expect(add(page, "author")).toBeFocused();

  // Opened, left empty.
  for (const field of ["notes", "author", "mood", "recommendedBy"]) {
    await pressEnter(page, add(page, field));
    await expect(fieldBox(page, field).or(sheet(page)).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(add(page, field)).toBeFocused();
  }
  await expect(page.getByTestId("undo-toast")).toHaveCount(0);

  for (const field of ["notes", "author", "tags", "series"]) {
    await pressEnter(page, add(page, field));
    await page.keyboard.type("Vu d'ici");
    await leaveField(page, "escape");
    await expect(button(page, field)).toBeFocused();
  }
  await pressEnter(page, add(page, "mood"));
  await pressEnter(page, fieldBox(page, "mood").getByText(t("books.mood.sombre"), { exact: true }));
  await expect(button(page, "mood")).toBeFocused();
  for (const field of ["recommendedBy", "loan"]) {
    await pressEnter(page, add(page, field));
    await pressEnter(page, person(page, "Camille"));
    if (field === "loan") {
      await expect(sheet(page).getByTestId("loan-sheet-return")).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await expect(sheet(page)).toHaveCount(0);
    await expect(button(page, field)).toBeFocused();
  }

  // Emptied by typing: its « + » takes the focus back.
  await pressEnter(page, button(page, "author"));
  await input(page, "author").fill("");
  await leaveField(page, "enter");
  await expect(add(page, "author")).toBeFocused();
});
