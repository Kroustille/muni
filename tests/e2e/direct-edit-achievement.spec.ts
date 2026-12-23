import { expect, test, type Page } from "@playwright/test";

import type { Achievement } from "../../src/domain/achievement";
import { achievementToWire } from "../../src/domain/achievement";
import { buildAchievement } from "../unit/memories-growth/fixtures";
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
  seedBareAchievement,
  seedBareBook,
  seedFullAchievement,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { closePicker, picker } from "./people-places-helpers";
import { parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 stage 4 (T2882): a réalisation the owner wrote is changed where it is read, everything
 * offline, each « Annuler » giving the exact value back. One Muni earned is read only.
 */

const box = (page: Page, field: string) => page.locator(`[data-field="${field}"]`);
const read = (page: Page, field: string) => box(page, field).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const linked = (page: Page) => page.getByTestId("achievement-linked-row");
const day = (page: Page, date: string) =>
  page.locator(`[data-testid=timeline-day][data-date="${date}"]`);
const pathOf = ({ id }: Pick<Achievement, "id">) => `/progression/realisations/${id}`;
const stored = async (page: Page, id: string) =>
  (await storedRow<Achievement>(page, "achievements", id))!;
/** What it holds, without its stamps. */
const values = async (page: Page, id: string) => {
  const { fieldsUpdatedAt: _stamps, ...kept } = await stored(page, id);
  return kept;
};

async function open(page: Page, achievement: Pick<Achievement, "id" | "title">): Promise<void> {
  await page.goto(pathOf(achievement));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(achievement.title);
}

/** Online once, so the page is there; then without the network. */
async function openOffline(page: Page, achievement: Achievement): Promise<void> {
  await open(page, achievement);
  await expect(page.getByTestId("achievement-linked")).toBeVisible();
  await page.context().setOffline(true);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the title and the text, touched, changed, emptied and undone, offline", async ({
    page,
  }) => {
    await signInReady(page);
    const { achievement } = await seedFullAchievement(page);
    const { id, title, body } = achievement;
    await openOffline(page, achievement);
    await expect(page.getByTestId("edit-hint")).toContainText(t("edit.hint.touch"));

    await typeInField(page, "title", "Semi-marathon de Paris");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect((await stored(page, id)).title).toBe("Semi-marathon de Paris");
    await expect(page.getByTestId("edit-hint")).toBeHidden();
    await undo(page).tap();
    await expect(read(page, "title")).toHaveText(title);
    expect((await stored(page, id)).title).toBe(title);

    // Never empty, never cut.
    await typeInField(page, "title", "  ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
    const long = "é".repeat(201);
    await typeInField(page, "title", long);
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(
      t("progression.achievement.error.titleTooLong"),
    );
    await expect(input(page)).toHaveValue(long);
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "enter");
    await expect(input(page)).toHaveCount(0);

    await typeInField(page, "body", "Finie !");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("edit.saved.body"));
    expect((await stored(page, id)).body).toBe("Finie !");
    await undo(page).tap();
    await expect(read(page, "body")).toHaveText(body!);

    await typeInField(page, "body", "");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("edit.removed.body"));
    await expect(page.locator(add("body"))).toBeVisible();
    expect((await stored(page, id)).body).toBeNull();
    await undo(page).tap();
    await expect(read(page, "body")).toHaveText(body!);

    // Kept without the network, after a reload.
    await typeInField(page, "title", "Semi-marathon de Paris");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Semi-marathon de Paris");
    expect(await values(page, id)).toEqual({
      ...(({ fieldsUpdatedAt: _none, ...before }) => before)(achievement),
      title: "Semi-marathon de Paris",
    });
  });

  test("« + Quelques mots » on a bare one, left empty then filled", async ({ page }) => {
    await signInReady(page);
    const achievement = await seedBareAchievement(page);
    await openOffline(page, achievement);
    expect(await fieldNames(page)).toEqual({
      fields: ["date", "title", "links"],
      adds: ["body"],
    });
    await expect(page.getByRole("button", { name: t("action.edit"), exact: true })).toHaveCount(0);

    await openField(page, "body");
    await leaveField(page, "tap");
    await expect(page.locator(add("body"))).toBeVisible();
    await openField(page, "title");
    await leaveField(page, "escape");
    await openField(page, "links");
    await closePicker(page);
    await openField(page, "date");
    await page.keyboard.press("Escape");
    await expect(toast(page)).toHaveCount(0);
    expect(await outboxIds(page, "achievementOutbox")).toEqual([]);

    await typeInField(page, "body", "21 km, enfin.");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("edit.added.body"));
    await expect(read(page, "body")).toHaveText("21 km, enfin.");
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
  });

  test("the date moves it in Fil de vie and in its summary of the month, without a reload", async ({
    page,
  }) => {
    await signInReady(page);
    const [earnedOn, movedTo] = [parisDateKey(-40), parisDateKey(-80)];
    const achievement = await seedBareAchievement(page, { earnedOn });
    await page.goto(`/souvenirs?month=${earnedOn.slice(0, 7)}`);
    await day(page, earnedOn).getByTestId("timeline-entry-link").tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(achievement.title);
    await page.evaluate(() => Object.assign(window, { __samePage: true }));

    const sheet = await openField(page, "date");
    await page.getByTestId("date-sheet-other").tap();
    // Today at the latest, as the form.
    await expect(page.getByTestId("date-sheet-input")).toHaveAttribute("max", parisDateKey());
    await page.getByTestId("date-sheet-input").fill(movedTo);
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(toast(page)).toContainText(t("edit.saved.date"));
    expect((await stored(page, achievement.id)).earnedOn).toBe(movedTo);

    // Its month is empty: « Plus tôt » shows it on its new day.
    await page.goBack();
    await expect(page.getByTestId("timeline-summary-empty")).toBeVisible();
    await expect(day(page, movedTo)).toContainText(achievement.title);
    await expect(day(page, earnedOn)).toHaveCount(0);
    await undo(page).tap();
    await expect(day(page, earnedOn)).toContainText(achievement.title);
    await expect(day(page, movedTo)).toHaveCount(0);
    await expect(page.getByTestId("timeline-summary-empty")).toHaveCount(0);
    expect(await page.evaluate(() => "__samePage" in window)).toBe(true);
  });

  test("« Liés »: one toast for the sheet; a person is let go with its cross", async ({ page }) => {
    await signInReady(page);
    const person = await seedPerson(page, "Camille");
    const [first, second] = [
      await seedBareBook(page, "Courir"),
      await seedBareBook(page, "Respirer"),
    ];
    const links: Achievement["links"] = [{ kind: "person", id: person.id }];
    const achievement = await seedBareAchievement(page, { links });
    await openOffline(page, achievement);
    await expect(linked(page)).toHaveText([/Camille/u]);

    await openField(page, "links");
    for (const { title } of [first, second]) {
      await picker(page).getByTestId("link-picker-result").filter({ hasText: title }).tap();
      await expect(
        picker(page).getByTestId("link-picker-selected").filter({ hasText: title }),
      ).toBeVisible();
    }
    // Saved at each pick, said once closed.
    await expect
      .poll(async () => (await stored(page, achievement.id)).links)
      .toEqual([...links, { kind: "item", id: first.id }, { kind: "item", id: second.id }]);
    await expect(toast(page)).toHaveCount(0);
    await closePicker(page);
    await expect(toast(page)).toContainText(t("edit.saved.links"));
    await expect(linked(page)).toHaveCount(3);
    await undo(page).tap();
    await expect(linked(page)).toHaveCount(1);
    expect((await stored(page, achievement.id)).links).toEqual(links);

    await linked(page)
      .getByRole("button", { name: t("memories.links.remove").replace("{title}", "Camille") })
      .tap();
    await expect(toast(page)).toContainText(t("edit.removed.link"));
    expect((await stored(page, achievement.id)).links).toEqual([]);
    await undo(page).tap();
    await expect(linked(page)).toHaveText([/Camille/u]);
  });

  test("one Muni earned: no field, no hint, only « Supprimer » and « Annuler »", async ({
    page,
  }) => {
    await signInReady(page);
    const book = await seedBareBook(page, "L'Anomalie");
    const earned = buildAchievement({
      title: "Premier livre lu",
      threshold: 1,
      links: [{ kind: "item", id: book.id }],
    });
    await seedLocal(page, { achievements: [earned] });
    await open(page, earned);
    await expect(linked(page)).toContainText(book.title);
    expect(await fieldNames(page)).toEqual({ fields: [], adds: [] });
    for (const absent of ["edit-hint", "edit-open", "edit-read", "souvenir-link-picker"]) {
      await expect(page.getByTestId(absent)).toHaveCount(0);
    }
    // Neither the day, the title nor the words of the header react.
    for (const part of ["achievement-date", "achievement-title", "achievement-origin"]) {
      await page.getByTestId(part).tap();
      await expect(page.getByRole("dialog").or(input(page))).toHaveCount(0);
    }
    await expectNoSeriousA11yViolations(page);

    await page.getByTestId("achievement-delete").tap();
    await expect(page.getByTestId("achievement-gone")).toHaveText(
      t("progression.achievement.detail.deleted"),
    );
    await expect(toast(page)).toContainText(t("progression.achievement.deleted"));
    // Its id stays: the evaluator never earns it again (015 FR-021).
    expect((await stored(page, earned.id)).deletedAt).not.toBeNull();
    await undo(page).tap();
    await expect(page.getByTestId("achievement-title")).toHaveText(earned.title);
  });

  test("deleted on another device while reading: « Restaurer » brings it back", async ({
    page,
  }) => {
    await signInReady(page);
    const achievement = await seedBareAchievement(page);
    await open(page, achievement);
    const deletedAt = new Date().toISOString();
    const response = await page.request.post("/api/sync/memories-growth/push", {
      headers: { origin: new URL(page.url()).origin },
      data: {
        achievements: [
          {
            ...achievementToWire({ ...achievement, deletedAt }),
            fields_updated_at: {
              deleted_at: `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`,
            },
          },
        ],
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByTestId("achievement-gone")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(achievement.title);
  });

  test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectApart(page, where);
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
      });
    };
    await open(page, await seedBareAchievement(page));
    await expect(page.getByTestId("edit-hint")).toBeVisible();
    await check("bare, with the hint and the « + » line");

    const { achievement, book } = await seedFullAchievement(page);
    await open(page, achievement);
    await expect(linked(page)).toContainText(book.title);
    await check("full");
    await openField(page, "title");
    await check("title open");
    await leaveField(page, "escape");
    await typeInField(page, "body", "a".repeat(5_001));
    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-message")).toBeVisible();
    await check("text too long");
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "escape");
    await openField(page, "date");
    await expectNoSeriousA11yViolations(page);
  });

  for (const { width, percent } of [
    { width: 320, percent: 100 },
    { width: 320, percent: 200 },
  ]) {
    test(`nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const check = async (where: string) => {
        await expectWhole(page, where);
        await expectApart(page, where);
      };
      await open(page, await seedBareAchievement(page));
      await setScreen(page, width, percent);
      await expect(page.getByTestId("edit-add-line")).toBeVisible();
      await check("bare");

      const person = await seedPerson(page, "Marie-Antoinette de Châteauneuf-du-Pape");
      const { achievement } = await seedFullAchievement(page, {
        title: "Anticonstitutionnellement, premier semi-marathon de Châteauneuf-du-Pape",
        links: [{ kind: "person", id: person.id }],
      });
      await open(page, achievement);
      await setScreen(page, width, percent);
      await expect(linked(page)).toContainText("Marie-Antoinette");
      await check("full");
      await openField(page, "title");
      await check("title open");
      await page.keyboard.type("Oh ! ");
      await leaveField(page, "enter");
      await expect(toast(page)).toBeVisible();
      await openField(page, "body");
      await check("text open");
      await leaveField(page, "ok");
      await openField(page, "date");
      await expectWhole(page, "date sheet");
    });
  }
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("each field is found, changed, left and undone", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { achievement } = await seedFullAchievement(page);
    const { id } = achievement;
    await seedBareBook(page, "Respirer");
    await open(page, achievement);
    await expectVisibleFocus(page, { include: "main" });
    const before = await values(page, id);
    const LINK = "[data-testid=souvenir-link-picker]";

    const change = (name: string, from: string, keys: () => Promise<void>) =>
      test.step(name, async () => {
        await tabTo(page, from);
        await page.keyboard.press("Enter");
        await keys();
        await expectFocusOn(page, from);
        await expect(toast(page)).toBeVisible();
        expect(await values(page, id)).not.toEqual(before);
        await tabTo(page, "[data-testid=undo-toast-action]");
        await page.keyboard.press("Enter");
        await expect.poll(() => values(page, id)).toEqual(before);
        await expect(toast(page)).toHaveCount(0);
      });

    await change("title", button("title"), async () => {
      await expect(input(page)).toBeFocused();
      await page.keyboard.type(", encore");
      await page.keyboard.press("Enter");
    });
    await change("date", button("date"), async () => {
      await tabTo(page, "[data-testid=date-sheet-yesterday]");
      await page.keyboard.press("Enter");
    });
    await change("text", button("body"), async () => {
      await expect(input(page)).toBeFocused();
      await page.keyboard.type(" Encore !");
      await page.keyboard.press("Escape");
    });
    await change("links", LINK, async () => {
      await expect(picker(page).getByRole("searchbox")).toBeFocused();
      await page.keyboard.type("Respirer");
      await expect(picker(page).getByTestId("link-picker-result")).toHaveCount(1);
      await tabTo(page, "[data-testid=link-picker-result]");
      await page.keyboard.press("Enter");
      await expect(picker(page).getByTestId("link-picker-selected")).toHaveCount(2);
      await page.keyboard.press("Escape");
      await expect(picker(page)).toHaveCount(0);
    });

    // Emptied: its « + » takes the focus.
    await tabTo(page, button("body"));
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, add("body"));
  });
});
