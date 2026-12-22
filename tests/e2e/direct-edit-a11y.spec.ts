import { expect, test, type Page } from "@playwright/test";

import type { Souvenir } from "../../src/domain/souvenir";
import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  leaveField,
  openField,
  seedBareSouvenir,
  seedFullSouvenir,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";

/**
 * 028 T2836 (SC-008, SC-009): a souvenir read and edited. axe in light and dark, 44 px targets
 * that never overlap, every field found, changed and undone with the keyboard alone, and nothing
 * cut or scrolling sideways at 320 px and 200 % text.
 */

const toast = (page: Page) => page.getByTestId("undo-toast");
const field = (page: Page, name: string) => page.locator(`[data-field="${name}"]`);

async function open(page: Page, id: string): Promise<void> {
  await page.goto(`/souvenirs/${id}`);
  await expect(field(page, "title")).toBeVisible();
}

/** A text being edited is touched on its whole ground: a line of words is lower than 44 px. */
const GROUND = ".direct-edit-ground";

async function expectTargets(page: Page): Promise<void> {
  await expectTargetsAtLeast44(page, { exclude: ["[data-testid=edit-input]"] });
  for (const input of await page.getByTestId("edit-input").all()) {
    const box = await page.locator(GROUND).filter({ has: input }).boundingBox();
    expect(box!.height, "the ground of the open text").toBeGreaterThanOrEqual(43.5);
  }
}

/** What a finger can touch never overlaps its neighbour (FR-033). */
async function expectApart(page: Page, where: string): Promise<void> {
  const overlaps = await page.evaluate((ground) => {
    const TOUCHED = `main [data-testid=edit-read], main ${ground}, main button, main a[href]`;
    const shown = [...document.querySelectorAll<HTMLElement>(TOUCHED)]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && box.height > 1);
    const name = (element: HTMLElement) =>
      `${element.dataset.testid ?? element.tagName} « ${element.textContent?.trim().slice(0, 30)} »`;
    const out: string[] = [];
    for (const [index, a] of shown.entries()) {
      for (const b of shown.slice(index + 1)) {
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
        const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (width > 1 && height > 1) out.push(`${name(a.element)} / ${name(b.element)}`);
      }
    }
    return out;
  }, GROUND);
  expect(overlaps, `${where}: targets on top of each other`).toEqual([]);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
      });
    };

    const bare = await seedBareSouvenir(page);
    await open(page, bare.id);
    await expect(page.getByTestId("edit-hint")).toBeVisible();
    await expectApart(page, "bare");
    await check("bare, with the hint and the « + » line");

    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    await expect(field(page, "with")).toContainText("Léa");
    await expectApart(page, "full");
    await check("full");

    await typeInField(page, "title", "Dîner chez Léa et Tom");
    await expectApart(page, "title open");
    await check("title open");
    await leaveField(page, "enter");
    await expect(toast(page)).toBeVisible();
    await toast(page).hover();
    await check("with the toast");

    await openField(page, "body");
    await expectApart(page, "story open");
    await check("story open");
    await typeInField(page, "body", "a".repeat(10_001));
    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-message")).toBeVisible();
    await check("story too long");
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "escape");
    await expect(page.getByTestId("edit-input")).toHaveCount(0);

    await openField(page, "mood");
    await expectApart(page, "choices open");
    await check("choices open");
    await leaveField(page, "escape");

    const sheet = await openField(page, "date");
    await check("date sheet open");
    await sheet.getByText(t("edit.date.other"), { exact: true }).tap();
    await expect(sheet.locator("input[type=date]")).toBeVisible();
    await check("another day");
    await sheet.getByRole("button", { name: t("action.close") }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await openField(page, "with");
    await check("people sheet open");
  });

  const SCREENS = [
    { width: 320, percent: 100 },
    { width: 390, percent: 200 },
    { width: 320, percent: 200 },
  ] as const;

  /** Root font size, as a phone's large text sets it. Lost at each page load. */
  async function setScreen(page: Page, width: number, percent: number): Promise<void> {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await page.evaluate((size) => {
      document.documentElement.style.setProperty("font-size", `${size}%`, "important");
    }, percent);
  }

  /** No sideways scroll, nothing outside the screen, no words cut by their box. */
  async function expectWhole(page: Page, where: string): Promise<void> {
    const found = await page.evaluate(async () => {
      // A sheet still sliding in goes past its own dialog.
      await Promise.allSettled(document.getAnimations().map(({ finished }) => finished));
      const root = document.documentElement;
      const out: string[] = [];
      if (root.scrollWidth > root.clientWidth + 1) out.push(`page ${root.scrollWidth} px wide`);
      const regions = "main, [role=dialog], dialog[open], [data-testid=undo-toast]";
      for (const region of document.querySelectorAll(regions)) {
        for (const element of [region, ...region.querySelectorAll<HTMLElement>("*")]) {
          if (!element.checkVisibility({ visibilityProperty: true })) continue;
          // A row that scrolls by itself (the picker's filters) shows its end on a swipe.
          if (element.closest(".overflow-x-auto") !== null) continue;
          const box = element.getBoundingClientRect();
          if (box.width <= 1 || box.height <= 1) continue;
          const style = getComputedStyle(element);
          const name = `${element.tagName.toLowerCase()} « ${element.textContent?.trim().slice(0, 30)} »`;
          if (box.left < -0.5 || box.right > root.clientWidth + 0.5) out.push(`${name} off screen`);
          if (element.closest("svg") !== null) continue;
          const clips = (overflow: string) => overflow === "hidden" || overflow === "clip";
          if (clips(style.overflowX) && element.scrollWidth > element.clientWidth + 1)
            out.push(`${name} cut on its side`);
          if (clips(style.overflowY) && element.scrollHeight > element.clientHeight + 1)
            out.push(`${name} cut at its foot`);
        }
      }
      return out;
    });
    expect(found, where).toEqual([]);
  }

  for (const { width, percent } of SCREENS) {
    test(`nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const check = async (where: string) => {
        await expectWhole(page, where);
        await expectApart(page, where);
      };

      const bare = await seedBareSouvenir(page, "Rétrospective cinématographique");
      await open(page, bare.id);
      await setScreen(page, width, percent);
      await expect(page.getByTestId("edit-add-line")).toBeVisible();
      await check("bare");

      const { souvenir } = await seedFullSouvenir(page, {
        title: "Anniversaire extraordinaire chez les grands-parents, à Châteauneuf-du-Pape",
      });
      await open(page, souvenir.id);
      await setScreen(page, width, percent);
      await expect(field(page, "with")).toContainText("Léa");
      await check("full");

      await openField(page, "title");
      await check("title open");
      await page.keyboard.type("Oh ! ");
      await leaveField(page, "enter");
      await expect(toast(page)).toBeVisible();
      await expectWhole(page, "toast");
      await openField(page, "body");
      await check("story open");
      await leaveField(page, "ok");
      await expect(page.getByTestId("edit-input")).toHaveCount(0);
      await openField(page, "mood");
      await check("choices open");
      await leaveField(page, "escape");

      const sheet = await openField(page, "date");
      await expectWhole(page, "date sheet");
      await sheet.getByText(t("edit.date.other"), { exact: true }).tap();
      await expectWhole(page, "another day");
      await sheet.getByRole("button", { name: t("action.close") }).tap();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await openField(page, "with");
      await expectWhole(page, "people sheet");
    });
  }
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  /** Presses Tab until the focus is on `selector`. */
  async function tabTo(page: Page, selector: string): Promise<void> {
    for (let step = 0; step < 120; step += 1) {
      await page.keyboard.press("Tab");
      if (await page.evaluate((to) => document.activeElement?.matches(to) ?? false, selector))
        return;
    }
    throw new Error(`Tab never reaches ${selector}`);
  }
  /** On a miss, says where the focus is. */
  const expectFocusOn = (page: Page, selector: string) =>
    expect
      .poll(() =>
        page.evaluate((to) => {
          const active = document.activeElement;
          return active?.matches(to) === true ? to : (active?.outerHTML.slice(0, 200) ?? "nowhere");
        }, selector),
      )
      .toBe(selector);

  const button = (name: string) => `[data-field="${name}"] [data-testid=edit-open]`;
  const changeButton = (name: string) => `[data-field="${name}"] [data-testid=edit-change]`;
  const add = (name: string) => `[data-add="${name}"]`;
  const UNDO = "[data-testid=undo-toast-action]";

  const values = async (page: Page, id: string) => {
    const { fieldsUpdatedAt: _stamps, ...kept } = (await storedRow<Souvenir>(
      page,
      "souvenirs",
      id,
    ))!;
    return kept;
  };

  /** Picks a name of the open picker, then closes it: the search has the focus. */
  async function pickByKeys(page: Page, name: string): Promise<void> {
    const picker = page.getByRole("dialog");
    await expect(picker.getByRole("searchbox")).toBeFocused();
    await page.keyboard.type(name);
    await expect(picker.getByTestId("link-picker-result")).toHaveCount(1);
    await tabTo(page, "[data-testid=link-picker-result]");
    await page.keyboard.press("Enter");
    await expect(
      picker.getByTestId("link-picker-selected").filter({ hasText: name }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
  }

  test("each field of a full souvenir is found, changed, left and undone", async ({ page }) => {
    test.slow();
    await signInReady(page);
    await seedPerson(page, "Camille");
    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    const before = await values(page, souvenir.id);

    const change = async (name: string, from: string, keys: () => Promise<void>) => {
      await test.step(name, async () => {
        await tabTo(page, from);
        await keys();
        await expectFocusOn(page, from);
        await expect(toast(page)).toBeVisible();
        expect(await values(page, souvenir.id)).not.toEqual(before);
        await tabTo(page, UNDO);
        await page.keyboard.press("Enter");
        await expect.poll(() => values(page, souvenir.id)).toEqual(before);
        await expect(toast(page)).toHaveCount(0);
      });
    };

    await change("title", button("title"), async () => {
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("edit-input")).toBeFocused();
      await page.keyboard.type(", encore");
      await page.keyboard.press("Enter");
    });
    await change("story", button("body"), async () => {
      await page.keyboard.press("Space");
      await expect(page.getByTestId("edit-input")).toBeFocused();
      await page.keyboard.type(" Encore !");
      await page.keyboard.press("Escape");
    });
    await change("mood", button("mood"), async () => {
      await page.keyboard.press("Enter");
      // The focus comes on the current choice, « Joyeux », the first one.
      await tabTo(page, "[data-value=apaisant]");
      await page.keyboard.press("Enter");
    });
    await change("date", button("date"), async () => {
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toBeVisible();
      await tabTo(page, "[data-testid=date-sheet-yesterday]");
      await page.keyboard.press("Enter");
    });
    await change("people", changeButton("with"), async () => {
      await page.keyboard.press("Enter");
      await pickByKeys(page, "Camille");
    });
    await change("favourite", "[data-field=favourite], [data-field=favourite] button", () =>
      page.keyboard.press("Space"),
    );

    // Tab leaves a text too, and saves it.
    await tabTo(page, button("title"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(" !");
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("edit-input")).toHaveCount(0);
    await expect(field(page, "title")).toContainText("Dîner chez Léa !");
  });

  test("each « + » opens, comes back when left empty, and hands the focus on once filled", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    await seedPerson(page, "Camille");
    const { id } = await seedBareSouvenir(page);
    await open(page, id);

    for (const name of ["body", "mood", "with", "where"]) {
      await test.step(`${name}, left empty`, async () => {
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

    await tabTo(page, add("body"));
    await page.keyboard.press("Enter");
    await page.keyboard.type("Un héron sur la rive.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("body"));

    await tabTo(page, add("mood"));
    await page.keyboard.press("Enter");
    await tabTo(page, "[data-value=apaisant]");
    await page.keyboard.press("Space");
    await expectFocusOn(page, button("mood"));

    // Its « + » is gone with the sheet: the field's own button, or the next « + ».
    await tabTo(page, add("with"));
    await page.keyboard.press("Enter");
    await pickByKeys(page, "Camille");
    await expect(field(page, "with")).toContainText("Camille");
    await expectFocusOn(page, `${changeButton("with")}, [data-add]`);

    // Emptied: the « + » is back, with the focus.
    await tabTo(page, button("body"));
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, add("body"));
  });

  test("a text emptied on a full souvenir gives the focus to its « + », come back alone", async ({
    page,
  }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    await expect(page.locator("[data-add]")).toHaveCount(0);
    await tabTo(page, button("body"));
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, add("body"));
  });

  test("the last person let go: the focus goes to « + Avec », even closed at once", async ({
    page,
  }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    await expect(field(page, "with")).toContainText("Léa");
    await tabTo(page, changeButton("with"));
    await page.keyboard.press("Enter");
    const chosen = page.getByRole("dialog").getByTestId("link-picker-selected");
    await expect(chosen).toHaveText("Léa");
    await tabTo(page, "[data-testid=link-picker-selected]");
    await page.keyboard.press("Enter");
    await expect(chosen).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(field(page, "with")).toHaveCount(0);
    await expectFocusOn(page, add("with"));
  });

  test("the focus is always seen", async ({ page }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    await expect(field(page, "with")).toContainText("Léa");
    await expectVisibleFocus(page, { include: "main" });
  });

  test("a text open and the date sheet pass axe on a wide screen", async ({ page }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await open(page, souvenir.id);
    await openField(page, "body");
    await expectNoSeriousA11yViolations(page);
    await leaveField(page, "escape");
    await openField(page, "date");
    await expectNoSeriousA11yViolations(page);
  });
});
