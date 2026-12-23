import { expect, test, type Locator, type Page } from "@playwright/test";

import type { Goal } from "../../src/domain/goal";
import type { Item } from "../../src/domain/item";
import type { Person } from "../../src/domain/person";
import type { Souvenir } from "../../src/domain/souvenir";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  seedBareBook,
  seedBareSouvenir,
  seedFullBook,
  seedFullGoal,
  seedFullSouvenir,
  seedPerson,
  sendToBackground,
  storedRow,
} from "./direct-edit-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 SC-001 (T2801): how many taps one change takes, keyboard excluded, on a phone. `today` is
 * what the page took before, `direct` what it takes now that the page is edited in place: the
 * souvenir's since T2833, the book's since T2862, the person's since T2883.
 */
const TAPS = {
  souvenirTitle: { today: 2, direct: 1 },
  souvenirMood: { today: 3, direct: 2 },
  souvenirPerson: { today: 3, direct: 2 },
  souvenirYesterday: { today: 4, direct: 2 },
  bookTitle: { today: 3, direct: 1 },
  /** `direct`: through « Autres… » while the book has none; then 2 to change it. */
  bookAmbiance: { today: 4, direct: 3 },
  bookLoan: { today: 4, direct: 2 },
  bookImpressions: { today: 3, direct: 1 },
  /** `today`: « ⋯ », « Modifier », « Enregistrer ». */
  personName: { today: 3, direct: 1 },
  goalTitle: { today: 3, direct: 1 },
} as const;

test.use(PHONE);

/** Counts what the finger does. Every touch of a test goes through it. */
function finger() {
  let count = 0;
  return {
    get taps() {
      return count;
    },
    async tap(target: Locator): Promise<void> {
      await target.tap();
      count += 1;
    },
  };
}

async function openSouvenir(page: Page, souvenir: Souvenir): Promise<void> {
  await page.goto(`/souvenirs/${souvenir.id}`);
  await expect(page.getByRole("heading", { level: 1, name: souvenir.title })).toBeVisible();
}

async function openBook(page: Page, book: Item): Promise<void> {
  await page.goto(`/items/${book.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(book.title);
}

/** What a finger touches to open a field that is filled. */
const read = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"]`).getByTestId("edit-read");
const add = (page: Page, field: string) => page.locator(`[data-add="${field}"]`);

const storedSouvenir = (page: Page, id: string) => storedRow<Souvenir>(page, "souvenirs", id);
const storedBook = (page: Page, id: string) => storedRow<Item>(page, "items", id);

test.describe("a souvenir", () => {
  test("its title", async ({ page }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(read(page, "title"));
    await expect(page.getByTestId("edit-input")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Dîner chez Léa et Tom");
    // The keyboard's own key ends it.
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.title"));
    expect((await storedSouvenir(page, souvenir.id))?.title).toBe("Dîner chez Léa et Tom");
    expect(hand.taps).toBe(TAPS.souvenirTitle.direct);
  });

  test("its mood", async ({ page }) => {
    await signInReady(page);
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(add(page, "mood"));
    await hand.tap(page.getByRole("button", { name: t("books.mood.apaisant"), exact: true }));

    await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));
    expect(hand.taps).toBe(TAPS.souvenirMood.direct);
  });

  test("a person", async ({ page }) => {
    await signInReady(page);
    const person = await seedPerson(page, "Camille");
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(add(page, "with"));
    const picker = page.getByTestId("link-picker");
    await hand.tap(picker.getByTestId("link-picker-result").filter({ hasText: person.name }));

    // Saved already: closing the sheet, in any way, only shows it.
    await expect
      .poll(async () => (await storedSouvenir(page, souvenir.id))?.links)
      .toEqual([{ kind: "person", id: person.id }]);
    expect(hand.taps).toBe(TAPS.souvenirPerson.direct);
  });

  test("its date, moved to yesterday", async ({ page }) => {
    await signInReady(page);
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(read(page, "date"));
    await hand.tap(page.getByTestId("date-sheet-yesterday"));

    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.date"));
    expect((await storedSouvenir(page, souvenir.id))?.occurredOn).toBe(parisDateKey(-1));
    expect(hand.taps).toBe(TAPS.souvenirYesterday.direct);
  });
});

test("a person's name", async ({ page }) => {
  await signInReady(page);
  const person = await seedPerson(page, "Cam");
  await page.goto(`/people/${person.id}`);
  await expect(page.getByTestId("person-name-title")).toHaveText("Cam");

  const hand = finger();
  await hand.tap(read(page, "name"));
  await expect(page.getByTestId("edit-input")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Camille");
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.name"));
  expect((await storedRow<Person>(page, "persons", person.id))?.name).toBe("Camille");
  expect(hand.taps).toBe(TAPS.personName.direct);
  expect(hand.taps).toBeLessThan(TAPS.personName.today);
});

test.describe("a book", () => {
  test("its title", async ({ page }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(read(page, "title"));
    await expect(page.getByTestId("edit-input")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("L'Anomalie, relu");
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.title"));
    expect((await storedBook(page, book.id))?.title).toBe("L'Anomalie, relu");
    expect(hand.taps).toBe(TAPS.bookTitle.direct);
  });

  test("its ambiance, then another one", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openBook(page, book);
    const mood = (key: "sombre" | "apaisant") =>
      page.getByRole("button", { name: t(`books.mood.${key}`), exact: true });

    const hand = finger();
    await hand.tap(page.getByTestId("edit-add-more"));
    await hand.tap(add(page, "mood"));
    await hand.tap(mood("sombre"));
    await expect(read(page, "mood")).toHaveText(t("books.mood.sombre"));
    expect((await storedBook(page, book.id))?.mood).toBe("sombre");
    expect(hand.taps).toBe(TAPS.bookAmbiance.direct);

    const again = finger();
    await again.tap(read(page, "mood"));
    await again.tap(mood("apaisant"));
    await expect(read(page, "mood")).toHaveText(t("books.mood.apaisant"));
    expect(again.taps).toBe(TAPS.bookAmbiance.direct - 1);
  });

  test("lent to someone known", async ({ page }) => {
    await signInReady(page);
    const person = await seedPerson(page, "Camille");
    const book = await seedBareBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(add(page, "loan"));
    // Names at once: nothing to type.
    await hand.tap(page.getByTestId("person-sheet-option").filter({ hasText: person.name }));

    // Saved already, from today: closing the sheet, in any way, only shows it.
    await expect
      .poll(async () => {
        const stored = await storedBook(page, book.id);
        return [stored?.loanedToPersonId, stored?.loanedAt];
      })
      .toEqual([person.id, parisDateKey()]);
    expect(hand.taps).toBe(TAPS.bookLoan.direct);
  });

  test("the first impressions", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(add(page, "notes"));
    await expect(page.getByTestId("edit-input")).toBeFocused();
    await page.keyboard.type("Je l'ai commencé dans le train.");
    // Leaving in any way saves, the app put away included: no tap to finish.
    await sendToBackground(page);

    await expect
      .poll(async () => (await storedBook(page, book.id))?.notes)
      .toBe("Je l'ai commencé dans le train.");
    expect(hand.taps).toBe(TAPS.bookImpressions.direct);
  });
});

test("a goal's title", async ({ page }) => {
  await signInReady(page);
  const goal = await seedFullGoal(page);
  await page.goto(`/progression/objectifs/${goal.id}`);

  const hand = finger();
  await hand.tap(read(page, "title"));
  await expect(page.getByTestId("edit-input")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Lire 3 romans");
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.title"));
  expect((await storedRow<Goal>(page, "goals", goal.id))?.title).toBe("Lire 3 romans");
  expect(hand.taps).toBe(TAPS.goalTitle.direct);
});
