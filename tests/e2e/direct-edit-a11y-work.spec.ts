import { expect, test, type Page } from "@playwright/test";

import type { BookQuote } from "../../src/domain/book-quote";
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
  leaveField,
  openField,
  seedBareBook,
  seedFullBook,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { locators } from "./list-helpers";
import { buildItem, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 T2865 (SC-008, SC-009): a book, a film and a series read and edited, on their page and in the
 * split panel. axe in light and dark, 44 px targets that never overlap, the keyboard alone, and
 * nothing cut or scrolling sideways at 320 px and 200 % text.
 */

const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const celebration = (page: Page) => page.getByTestId("celebration-toast");
const field = (page: Page, name: string) =>
  page.locator(`[data-field="${name}"][data-pattern]`).filter({ visible: true });
const more = (page: Page) => page.getByTestId("edit-add-more");
const status = (page: Page, name: "reading" | "read") =>
  page.getByTestId("detail-status").getByRole("tab", { name: t(`status.${name}`), exact: true });
const close = (page: Page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: t("action.close"), exact: true })
    .last();

async function openWork(page: Page, item: Item): Promise<void> {
  await page.goto(`/items/${item.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.title);
}

const LONG_WORDS = {
  title: "Anticonstitutionnellement vôtre, ou l'extraordinaire bibliothécaire de Châteauneuf",
  author: "Marie-Emmanuelle Vandenbrouck-Châteaubriand",
  tags: ["développement personnel", "autobiographique"],
  seriesName: "Les Chroniques extraordinaires",
  publisher: "Éditions Gallimard Jeunesse",
};

const FILM = {
  type: "movie",
  title: "Anatomie d'une chute",
  mediaKind: "film",
  director: "Justine Triet",
  releaseYear: 2023,
  status: "watched",
  watchedAt: parisDateKey(-3),
  rating: 5,
  franchiseName: "Procès",
  franchiseOrder: 1,
} as const;

const SERIES = {
  type: "movie",
  title: "Dark",
  mediaKind: "series",
  status: "in_progress",
  nextEpisodeKey: "S1E3",
} as const;

// Each test has its own account, and the whole file would last minutes in one worker.
test.describe.configure({ mode: "parallel" });

test.describe("on a phone", () => {
  test.use(PHONE);

  test("a book: axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      });
    };

    await openWork(page, await seedBareBook(page));
    await check("bare, with the hint and the « + » line");
    await more(page).tap();
    await check("« Autres… » unfolded");
    await openField(page, "loan");
    await check("loan sheet, nobody yet");
    await close(page).tap();
    await openField(page, "tags");
    await page.keyboard.type("roman");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("edit-tag-remove")).toBeVisible();
    await check("tags open");
    await leaveField(page, "escape");

    const { book, quote } = await seedFullBook(page);
    await openWork(page, book);
    await expect(field(page, `quote:${quote.id}`)).toBeVisible();
    await expect(field(page, "loan")).toContainText("Alex");
    await check("full");
    const days = await openField(page, "finishedOn");
    await check("finish day sheet");
    await days.getByTestId("date-sheet-other").tap();
    await check("another finish day");
    await close(page).tap();
    await status(page, "reading").tap();
    await status(page, "read").tap();
    await page.getByTestId("finish-date-other").tap();
    await check("just « Lu », another day asked");

    await openField(page, "author");
    await check("author open");
    await typeInField(page, "notes", "Je le relirai cet hiver.");
    await check("impressions open");
    await leaveField(page, "ok");
    await expect(toast(page)).toBeVisible();
    await toast(page).hover();
    await check("with the toast");

    await openField(page, "mood");
    await check("choices open");
    await leaveField(page, "escape");
    await openField(page, "series");
    await page.getByTestId("edit-input").nth(1).fill("un");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toBeVisible();
    await check("a tome that is no number");
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "escape");
    await expect(page.getByTestId("edit-input")).toHaveCount(0);

    await openField(page, `quote:${quote.id}`);
    await check("citation open");
    await leaveField(page, "ok");
    await openField(page, "loan");
    await expect(page.getByTestId("loan-sheet-since")).toBeVisible();
    await check("loan sheet, lent");
  });

  test("a book being read, a film and a series: axe and 44 px targets", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { book } = await seedFullBook(page, {
      status: "reading",
      finishedOn: null,
      pagesRead: 212,
    });
    const [film, series] = [buildItem(FILM), buildItem(SERIES)];
    await seedLocal(page, { items: [film, series] });
    const check = async () => {
      await expectNoSeriousA11yViolations(page);
      await expectTargets(page);
      if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, page.url());
    };

    await openWork(page, book);
    await check();
    await openField(page, "page");
    await check();
    await openWork(page, film);
    await check();
    await openField(page, "saga");
    await check();
    await openWork(page, series);
    await check();
    await openField(page, "reminder");
    await check();
  });

  const SCREENS = [
    { width: 320, percent: 100 },
    { width: 390, percent: 200 },
    { width: 320, percent: 200 },
  ] as const;

  for (const { width, percent } of SCREENS) {
    test(`a book: nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const check = async (where: string) => {
        await expectWhole(page, where);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      };

      await openWork(page, await seedBareBook(page, "Rétrospective cinématographique"));
      await setScreen(page, width, percent);
      await more(page).tap();
      await expect(more(page)).toHaveCount(0);
      await check("bare, « Autres… » unfolded");

      const { book, quote } = await seedFullBook(page, LONG_WORDS);
      await openWork(page, book);
      await setScreen(page, width, percent);
      await expect(field(page, "loan")).toContainText("Alex");
      await expect(field(page, `quote:${quote.id}`)).toBeVisible();
      await check("full");

      const days = await openField(page, "finishedOn");
      await expectWhole(page, "finish day sheet");
      await days.getByTestId("date-sheet-other").tap();
      await expectWhole(page, "another finish day");
      await close(page).tap();
      await status(page, "reading").tap();
      await status(page, "read").tap();
      await page.getByTestId("finish-date-other").tap();
      await check("just « Lu », another day asked");
      await openField(page, "title");
      await check("title open");
      await openField(page, "author");
      await check("author open");
      await openField(page, "notes");
      await page.keyboard.type("Oh ! ");
      await check("impressions open");
      await leaveField(page, "ok");
      await expect(toast(page)).toBeVisible();
      await expectWhole(page, "toast");
      for (const name of ["tags", "series", "mood", "pace", `quote:${quote.id}`]) {
        await openField(page, name);
        await check(`${name} open`);
        await leaveField(page, "escape");
      }
      await openField(page, "recommendedBy");
      await expectWhole(page, "recommender sheet");
      await close(page).tap();
      await openField(page, "loan");
      await expect(page.getByTestId("loan-sheet-since")).toBeVisible();
      await expectWhole(page, "loan sheet");
    });
  }

  test("« Bravo » whole in its card at 320 px and 200 % text", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page, "Rétrospective cinématographique");
    await openWork(page, book);
    await setScreen(page, 320, 200);
    await page
      .getByTestId("detail-status")
      .getByRole("tab", { name: t("status.read") })
      .tap();
    // Once « Annuler » is gone.
    await expect(celebration(page)).toContainText(book.title, { timeout: 10_000 });
    await expectWhole(page, "celebration");
  });

  test("a book being read, a film and a series whole at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const { book } = await seedFullBook(page, {
      ...LONG_WORDS,
      status: "reading",
      finishedOn: null,
      pagesRead: 212,
    });
    const [film, series] = [buildItem(FILM), buildItem(SERIES)];
    await seedLocal(page, { items: [film, series] });
    for (const [work, name] of [
      [book, "page"],
      [film, "saga"],
      [series, "reminder"],
    ] as const) {
      await openWork(page, work);
      await setScreen(page, 320, 200);
      await expectWhole(page, `${work.title}, read`);
      await expectApart(page, `${work.title}, read`);
      await openField(page, name);
      await expectWhole(page, `${work.title}, ${name} open`);
    }
  });
});

test.describe("in the split panel", () => {
  const PANEL = "main aside";
  const panel = (page: Page) => page.getByRole("complementary", { name: t("item.detailPanel") });

  for (const width of [768, 1280]) {
    test(`at ${width} px: axe, 44 px targets, nothing cut, a book full then bare`, async ({
      page,
    }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await signInReady(page);
      const { book, quote } = await seedFullBook(page, LONG_WORDS);
      const bare = await seedBareBook(page);
      const check = async (where: string) => {
        await test.step(where, async () => {
          await expectWhole(page, where, PANEL);
          if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where, PANEL);
          await expectTargets(
            page,
            (await page.getByRole("dialog").count()) > 0 ? "dialog" : PANEL,
          );
          await expectNoSeriousA11yViolations(page);
        });
      };

      // The full book is finished: « Lus ».
      await page.goto("/lists/books");
      await page.getByTestId("list-tab-read").click();
      await locators.itemLink(page, book.title).first().click();
      await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText(book.title);
      await expect(field(page, "loan")).toContainText("Alex");
      await check("full");
      for (const name of ["title", "notes", "tags", "series", "mood", `quote:${quote.id}`]) {
        await openField(page, name);
        await check(`${name} open`);
        await leaveField(page, "escape");
        await expect(page.locator("[data-open]")).toHaveCount(0);
      }
      await openField(page, "loan");
      await check("loan sheet");
      await close(page).click();

      // The button each field gives the keyboard, « Modifier qui l'a conseillé », shows whole.
      const [edge, buttons] = [
        (await panel(page).boundingBox())!,
        await panel(page).getByTestId("edit-open").all(),
      ];
      for (const open of buttons) {
        await page.keyboard.press("Shift");
        await open.focus();
        const box = (await open.boundingBox())!;
        expect(box.width, "shown to the keyboard").toBeGreaterThan(44);
        expect.soft(box.x, await open.innerText()).toBeGreaterThanOrEqual(edge.x);
        expect
          .soft(box.x + box.width, await open.innerText())
          .toBeLessThanOrEqual(edge.x + edge.width);
      }

      await page.getByTestId("list-tab-to_read").click();
      await locators.itemLink(page, bare.title).first().click();
      await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText(bare.title);
      await more(page).click();
      await check("bare, « Autres… » unfolded");
    });
  }
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const inSheet = (testId: string) => `dialog [data-testid=${testId}]`;

  test("each field of a full book is found, changed, left and undone", async ({ page }) => {
    test.slow();
    await signInReady(page);
    await seedPerson(page, "Zoé");
    const { book, quote } = await seedFullBook(page);
    await openWork(page, book);
    await expect(field(page, `quote:${quote.id}`)).toBeVisible();
    const values = async () => {
      const rows = [
        await storedRow<Item>(page, "items", book.id),
        await storedRow<BookQuote>(page, "bookQuotes", quote.id),
      ];
      return rows.map((row) => ({ ...row, fieldsUpdatedAt: null }));
    };
    const before = await values();

    /** `back`: where the focus must be once left. */
    const change = async (name: string, from: string, keys: () => Promise<void>, back = from) => {
      await test.step(name, async () => {
        await tabTo(page, from);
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
    const typing = (words: string, end: "Enter" | "Escape") => async () => {
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("edit-input").first()).toBeFocused();
      await page.keyboard.type(words);
      await page.keyboard.press(end);
    };

    await change("title", button("title"), typing(", encore", "Enter"));
    await change("author", button("author"), typing(" fils", "Enter"));
    await change("impressions", button("notes"), typing(" Encore !", "Escape"));
    await change("recommendedBy", button("recommendedBy"), async () => {
      await page.keyboard.press("Enter");
      await tabTo(page, inSheet("person-sheet-search"));
      await page.keyboard.type("Zoé");
      await expect(page.getByTestId("person-sheet-option")).toHaveCount(1);
      await tabTo(page, inSheet("person-sheet-option"));
      await page.keyboard.press("Enter");
    });
    const star = (checked: boolean) => `[data-field=stars] [aria-checked=${String(checked)}]`;
    await change("stars", star(true), () => page.keyboard.press("ArrowRight"), star(true));
    await change("status", "[data-field=status] [role=tab]", async () => {
      await page.keyboard.press("ArrowLeft");
      await expect(field(page, "finishedOn")).toHaveCount(0);
    });
    await change("finish day", button("finishedOn"), async () => {
      await page.keyboard.press("Enter");
      await tabTo(page, inSheet("date-sheet-unknown"));
      await page.keyboard.press("Space");
    });
    await change(
      "« Je l'ai »",
      "[data-testid=detail-got-it]",
      () => page.keyboard.press("Enter"),
      add("notOwned"),
    );
    await change("tags", button("tags"), async () => {
      await typing("à relire", "Enter")();
      await expect(page.getByTestId("edit-tag-remove")).toHaveCount(3);
      await page.keyboard.press("Escape");
    });
    await change("série", button("series"), async () => {
      await typing(" longs", "Escape")();
    });
    await change("tome", button("series"), async () => {
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("2");
      await page.keyboard.press("Enter");
    });
    await change("ambiance", button("mood"), async () => {
      await page.keyboard.press("Enter");
      await tabTo(page, "[data-field=mood] [aria-pressed=false]");
      await page.keyboard.press("Enter");
    });
    await change(
      "loan, given back",
      button("loan"),
      async () => {
        await page.keyboard.press("Enter");
        await tabTo(page, inSheet("loan-sheet-return"));
        await page.keyboard.press("Enter");
      },
      add("loan"),
    );
    await change("citation", button(`quote:${quote.id}`), typing(" Jamais.", "Escape"));
    await change(
      "citation, deleted",
      button(`quote:${quote.id}`),
      async () => {
        await page.keyboard.press("Enter");
        await tabTo(page, "[data-testid=edit-remove]");
        await page.keyboard.press("Enter");
      },
      "[data-testid=detail-add-quote]",
    );
  });

  test("a bare book: each « + » opens, and comes back with the focus when left empty", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    await seedPerson(page, "Zoé");
    const book = await seedBareBook(page);
    await openWork(page, book);

    await tabTo(page, "[data-testid=edit-add-more]");
    await page.keyboard.press("Enter");
    // Unfolded: the focus is on the first one that was hidden.
    await expectFocusOn(page, add("author"));
    const NAMES = [
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "author",
      "mood",
      "pace",
      "series",
      "edition",
    ];
    for (const name of NAMES) {
      await test.step(name, async () => {
        await tabTo(page, add(name));
        await page.keyboard.press("Enter");
        await expect(
          page.getByRole("dialog").or(page.locator(`[data-field="${name}"][data-open]`)),
        ).toBeVisible();
        await page.keyboard.press("Escape");
        await expectFocusOn(page, add(name));
      });
    }
    await expect(toast(page)).toHaveCount(0);

    // Lent with the keyboard: its line takes the focus.
    await tabTo(page, add("loan"));
    await page.keyboard.press("Enter");
    await tabTo(page, inSheet("person-sheet-option"));
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("loan-sheet-since")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(field(page, "loan")).toContainText("Zoé");
    await expectFocusOn(page, button("loan"));
  });

  test("the focus is always seen, on the page and in the panel", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openWork(page, book);
    await expect(field(page, "loan")).toContainText("Alex");
    await expectVisibleFocus(page, { include: "main" });

    await page.goto("/lists/books");
    await page.getByTestId("list-tab-read").click();
    await locators.itemLink(page, book.title).first().click();
    await expect(field(page, "loan")).toContainText("Alex");
    await expectVisibleFocus(page, { include: "main aside" });
  });
});
