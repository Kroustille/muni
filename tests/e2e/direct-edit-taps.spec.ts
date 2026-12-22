import { expect, test, type Locator, type Page } from "@playwright/test";

import type { Item } from "../../src/domain/item";
import type { Souvenir } from "../../src/domain/souvenir";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  seedBareBook,
  seedBareSouvenir,
  seedFullBook,
  seedFullSouvenir,
  seedPerson,
  storedRow,
} from "./direct-edit-helpers";
import { selectors } from "./list-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 SC-001 (T2801): how many taps one change takes, keyboard excluded, on a phone. `today` is
 * what the page takes now and what each test checks; `direct` is what it must take once the page
 * is edited in place. A page's swap (T2833, T2862) rewrites its steps and checks `direct`.
 */
const TAPS = {
  souvenirTitle: { today: 2, direct: 1 },
  souvenirMood: { today: 3, direct: 2 },
  souvenirPerson: { today: 3, direct: 2 },
  souvenirYesterday: { today: 4, direct: 2 },
  bookTitle: { today: 3, direct: 1 },
  /** `direct`: the first time, through « Autres… »; then 2. */
  bookAmbiance: { today: 4, direct: 3 },
  bookLoan: { today: 4, direct: 2 },
  bookImpressions: { today: 3, direct: 1 },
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
    /**
     * One tap in the phone's own picker (the day of a date field, the line of a list). A test
     * can't touch it, so the value is set instead.
     */
    async pick(choose: () => Promise<unknown>): Promise<void> {
      await choose();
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
  await expect(page.getByTestId("detail-title")).toHaveText(book.title);
}

const storedSouvenir = (page: Page, id: string) => storedRow<Souvenir>(page, "souvenirs", id);
const storedBook = (page: Page, id: string) => storedRow<Item>(page, "items", id);

test.describe("a souvenir", () => {
  const sheet = (page: Page) => page.getByTestId("souvenir-sheet");
  const save = (page: Page) => sheet(page).getByTestId("souvenir-submit");

  test("its title", async ({ page }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(page.getByTestId("souvenir-edit"));
    // The sheet opens with the cursor in the title: no tap for it.
    await expect(sheet(page).getByLabel(t("field.title"), { exact: true })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Dîner chez Léa et Tom");
    await hand.tap(save(page));

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dîner chez Léa et Tom");
    expect(hand.taps).toBe(TAPS.souvenirTitle.today);
  });

  test("its mood", async ({ page }) => {
    await signInReady(page);
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(page.getByTestId("souvenir-edit"));
    await hand.tap(
      sheet(page).getByRole("button", { name: t("books.mood.apaisant"), exact: true }),
    );
    await hand.tap(save(page));

    await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));
    expect(hand.taps).toBe(TAPS.souvenirMood.today);
  });

  test("a person", async ({ page }) => {
    await signInReady(page);
    const person = await seedPerson(page, "Camille");
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(page.getByTestId("souvenir-add-person"));
    const picker = page.getByTestId("link-picker");
    await hand.tap(picker.getByTestId("link-picker-result").filter({ hasText: person.name }));
    await hand.tap(picker.getByTestId("link-picker-done"));

    await expect(page.getByTestId("souvenir-entity-chip")).toHaveText(person.name);
    expect(hand.taps).toBe(TAPS.souvenirPerson.today);
  });

  test("its date, moved to yesterday", async ({ page }) => {
    await signInReady(page);
    const souvenir = await seedBareSouvenir(page);
    await openSouvenir(page, souvenir);

    const hand = finger();
    await hand.tap(page.getByTestId("souvenir-edit"));
    const date = sheet(page).getByLabel(t("memories.field.date"));
    await hand.tap(date);
    // The first of a month, the calendar needs one more tap to turn back a page: not counted.
    await hand.pick(() => date.fill(parisDateKey(-1)));
    await hand.tap(save(page));

    await expect(sheet(page)).toHaveCount(0);
    expect((await storedSouvenir(page, souvenir.id))?.occurredOn).toBe(parisDateKey(-1));
    expect(hand.taps).toBe(TAPS.souvenirYesterday.today);
  });
});

test.describe("a book", () => {
  const form = (page: Page) => page.getByRole("main").locator("form");
  const save = (page: Page) =>
    page
      .getByTestId("detail-edit-bar")
      .getByRole("button", { name: selectors.actionSave, exact: true });
  const expectSaved = async (page: Page) => {
    await expect(page.getByTestId("item-save-status")).toHaveText(t("item.saved"));
    await expect(page.getByTestId("detail-edit-bar")).toHaveCount(0);
  };

  test("its title", async ({ page }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(page.getByTestId("detail-edit"));
    const title = form(page).getByLabel(t("field.title"), { exact: true });
    await expect(title).toBeVisible();
    // The form opens without a cursor: the title needs its own tap.
    await expect(title).not.toBeFocused();
    await hand.tap(title);
    await title.fill("L'Anomalie, relu");
    await hand.tap(save(page));

    await expectSaved(page);
    await expect(page.getByTestId("detail-title")).toHaveText("L'Anomalie, relu");
    expect(hand.taps).toBe(TAPS.bookTitle.today);
  });

  test("its ambiance", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(page.getByTestId("detail-edit"));
    const mood = form(page).getByLabel(t("books.discovery.mood"));
    await hand.tap(mood);
    await hand.pick(() => mood.selectOption({ label: t("books.mood.sombre") }));
    await hand.tap(save(page));

    await expectSaved(page);
    expect((await storedBook(page, book.id))?.mood).toBe("sombre");
    expect(hand.taps).toBe(TAPS.bookAmbiance.today);
  });

  test("lent to someone known", async ({ page }) => {
    await signInReady(page);
    const person = await seedPerson(page, "Camille");
    const book = await seedBareBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(page.getByTestId("detail-edit"));
    const borrower = form(page).getByTestId("book-loaned-to");
    await hand.tap(borrower);
    // Nobody is proposed until a letter is typed.
    await expect(page.getByTestId("book-loaned-to-option")).toHaveCount(0);
    await page.keyboard.type("Cam");
    await hand.tap(page.getByTestId("book-loaned-to-option").filter({ hasText: person.name }));
    await hand.tap(save(page));

    await expectSaved(page);
    const stored = await storedBook(page, book.id);
    expect(stored?.loanedToPersonId).toBe(person.id);
    expect(stored?.loanedAt).not.toBeNull();
    expect(hand.taps).toBe(TAPS.bookLoan.today);
  });

  test("the first impressions", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openBook(page, book);

    const hand = finger();
    await hand.tap(page.getByRole("button", { name: t("detail.addImpressions") }));
    const notes = form(page).getByLabel(t("field.notes"));
    await expect(notes).toBeVisible();
    // « Ajouter tes impressions » opens the whole form, not the text.
    await expect(notes).not.toBeFocused();
    await hand.tap(notes);
    await notes.fill("Je l'ai commencé dans le train.");
    await hand.tap(save(page));

    await expectSaved(page);
    await expect(page.getByTestId("detail-impressions")).toContainText("dans le train");
    expect(hand.taps).toBe(TAPS.bookImpressions.today);
  });
});
