import { expect, test, type Page } from "@playwright/test";

import { periodForPreset, type Goal } from "../../src/domain/goal";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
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
  readStore,
  seedBareGoal,
  seedFullGoal,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { buildItem, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 stage 4 (T2881): a goal is changed where it is read. Its period and its follow-up have a
 * small sheet each, saved whole or not at all. Everything offline; « Annuler » gives the exact
 * goal back.
 */
test.use(PHONE);

const read = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"]`).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action").tap();
const status = (page: Page) => page.getByTestId("goal-sheet-status");
const progress = (page: Page) => page.getByTestId("goal-progress");
const close = (page: Page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: t("action.close") })
    .tap();
const celebration = (page: Page) => page.getByTestId("celebration-toast");

const stored = async (page: Page, id: string) => {
  const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<Goal>(page, "goals", id))!;
  return values;
};
const values = ({ fieldsUpdatedAt: _stamps, ...rest }: Goal) => rest;
const said = (key: Parameters<typeof t>[0], words: Record<string, string>) =>
  Object.entries(words).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));

async function open(page: Page, goal: Goal): Promise<void> {
  await page.goto(`/progression/objectifs/${goal.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(goal.title);
}
async function openOffline(page: Page, goal: Goal): Promise<void> {
  await open(page, goal);
  await page.context().setOffline(true);
}

/** Two books and a film finished today: a goal has something to count again. */
const seedFinished = (page: Page) =>
  seedLocal(page, {
    items: [
      ...["Dune", "Jacaranda"].map((title) =>
        buildItem({ type: "book", title, status: "read", finishedOn: parisDateKey() }),
      ),
      buildItem({
        type: "movie",
        title: "Playtime",
        mediaKind: "film",
        status: "watched",
        watchedAt: parisDateKey(),
      }),
    ],
  });

test("the title and the réflexion, touched, changed, emptied and undone", async ({ page }) => {
  await signInReady(page);
  const goal = await seedFullGoal(page);
  await openOffline(page, goal);

  await typeInField(page, "title", "Lire 3 romans");
  await leaveField(page, "enter");
  await expect(toast(page)).toContainText(t("edit.saved.title"));
  expect((await stored(page, goal.id)).title).toBe("Lire 3 romans");
  await undo(page);
  await expect(read(page, "title")).toHaveText(goal.title);
  expect(await stored(page, goal.id)).toEqual(values(goal));

  await typeInField(page, "title", " ");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
  await expect(read(page, "title")).toHaveText(goal.title);

  await typeInField(page, "reflection", "Le matin, dans le train.");
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.saved.reflection"));
  expect((await stored(page, goal.id)).reflection).toBe("Le matin, dans le train.");
  await undo(page);
  await expect(read(page, "reflection")).toHaveText(goal.reflection!);

  await typeInField(page, "reflection", "");
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.removed.reflection"));
  await expect(page.getByTestId("goal-reflection")).toBeHidden();
  expect((await stored(page, goal.id)).reflection).toBeNull();
  await undo(page);
  await expect(read(page, "reflection")).toHaveText(goal.reflection!);

  // Kept without the network, after a reload.
  await typeInField(page, "title", "Lire encore");
  await leaveField(page, "tap");
  await expect(toast(page)).toContainText(t("edit.saved.title"));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lire encore");
});

test("« + Réflexion » on a bare goal, and only it", async ({ page }) => {
  await signInReady(page);
  const goal = await seedBareGoal(page);
  await openOffline(page, goal);
  expect(await fieldNames(page)).toEqual({
    fields: ["title", "period", "follow"],
    adds: ["reflection"],
  });
  await openField(page, "reflection");
  await leaveField(page, "escape");
  await expect(page.locator(add("reflection"))).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  expect(await outboxIds(page, "goalOutbox")).toEqual([]);

  await openField(page, "reflection");
  await page.keyboard.type("Un chapitre par soir.");
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.added.reflection"));
  await expect(read(page, "reflection")).toHaveText("Un chapitre par soir.");
  await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
});

test("a period in two taps, counted again at once, and its exact dates back", async ({ page }) => {
  await signInReady(page);
  await seedFinished(page);
  // Two months ago: nothing of today counts, and « Annuler » must not give this month.
  const goal = await seedFullGoal(page, periodForPreset("month", parisDateKey(-70)));
  await openOffline(page, goal);
  const none = said("progression.goals.result.ended", {
    count: "0",
    target: "3",
    period: t("progression.goals.result.period.month"),
    domain: t("progression.goals.result.domain.books"),
  });
  await expect(progress(page)).toHaveText(none);

  const sheet = await openField(page, "period");
  await expect(sheet.getByTestId("goal-period-month")).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("button", { name: t("action.save") })).toHaveCount(0);
  await sheet.getByTestId("goal-period-custom").tap();
  await sheet.getByTestId("goal-end").fill(parisDateKey());
  // Never while the wheels turn.
  expect((await stored(page, goal.id)).endDate).toBe(goal.endDate);
  await close(page);
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.period"));
  await expect(progress(page)).toHaveText(
    said("progression.goals.progress", { count: "2", target: "3" }),
  );
  await expect(page.getByTestId("goal-counted-row")).toHaveCount(2);
  expect(await stored(page, goal.id)).toEqual({
    ...values(goal),
    periodKind: "custom",
    endDate: parisDateKey(),
  });
  await undo(page);
  await expect(progress(page)).toHaveText(none);
  expect(await stored(page, goal.id)).toEqual(values(goal));

  // A preset saves and closes.
  await (await openField(page, "period")).getByTestId("goal-period-quarter").tap();
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.period"));
  expect(await stored(page, goal.id)).toEqual({
    ...values(goal),
    periodKind: "quarter",
    ...periodForPreset("quarter", goal.startDate),
  });
  await undo(page);
  await expect.poll(() => stored(page, goal.id)).toEqual(values(goal));
});

test("a custom period waits for its two dates, in the right order", async ({ page }) => {
  await signInReady(page);
  const goal = await seedFullGoal(page, {
    periodKind: "custom",
    startDate: "2026-03-01",
    endDate: "2026-04-15",
  });
  await openOffline(page, goal);
  const kept = said("progression.goals.period.kept", {
    period: await page.getByTestId("goal-period").innerText(),
  });

  const sheet = await openField(page, "period");
  await sheet.getByTestId("goal-end").fill("");
  await sheet.getByTestId("goal-start").focus();
  await expect(status(page)).toHaveText(`${t("progression.goals.period.twoDates")} ${kept}`);
  await sheet.getByTestId("goal-end").fill("2026-02-01");
  await sheet.getByTestId("goal-start").focus();
  await expect(status(page)).toHaveText(`${t("progression.goals.error.invalidPeriod")} ${kept}`);
  expect(await outboxIds(page, "goalOutbox")).toEqual([]);

  // Still usable: the start moves too, and both are right.
  await sheet.getByTestId("goal-start").fill("2026-01-10");
  await sheet.getByTestId("goal-end").focus();
  await expect(status(page)).not.toContainText(kept);
  expect(await stored(page, goal.id)).toMatchObject({
    startDate: "2026-01-10",
    endDate: "2026-02-01",
  });

  // Closed on a missing date: the last whole period stays.
  await sheet.getByTestId("goal-start").fill("");
  await close(page);
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.period"));
  expect((await stored(page, goal.id)).startDate).toBe("2026-01-10");
  await undo(page);
  await expect.poll(() => stored(page, goal.id)).toEqual(values(goal));
});

test("what is followed: counted again at once, one « Annuler » for the sheet", async ({ page }) => {
  await signInReady(page);
  await seedFinished(page);
  const goal = await seedFullGoal(page, { targetCount: 4 });
  await openOffline(page, goal);
  await expect(page.getByTestId("goal-follow")).toHaveText(
    said("progression.goals.follow.count", {
      what: t("progression.goals.metric.books"),
      count: "4",
    }),
  );

  const sheet = await openField(page, "follow");
  await expect(status(page)).toHaveText(
    said("progression.goals.progress", { count: "2", target: "4" }),
  );
  await sheet.getByTestId("goal-metric-movies").tap();
  await expect(status(page)).toHaveText(
    said("progression.goals.progress", { count: "1", target: "4" }),
  );
  const target = sheet.getByTestId("goal-target");
  await target.fill("5");
  expect((await stored(page, goal.id)).targetCount).toBe(4);
  await target.press("Enter");
  await expect(status(page)).toHaveText(
    said("progression.goals.progress", { count: "1", target: "5" }),
  );
  expect(await stored(page, goal.id)).toEqual({
    ...values(goal),
    metric: "movies",
    targetCount: 5,
  });

  // Emptied: the last whole one still applies, and the sheet says so.
  await target.fill("");
  await target.press("Enter");
  await expect(status(page)).toContainText(t("progression.goals.error.targetRequired"));
  await expect(status(page)).toContainText(
    said("progression.goals.follow.kept", {
      follow: said("progression.goals.follow.count", {
        what: t("progression.goals.metric.movies"),
        count: "5",
      }),
    }),
  );
  await close(page);
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.follow"));
  await expect(page.getByTestId("goal-counted-row")).toHaveText(/Playtime/u);
  expect((await stored(page, goal.id)).targetCount).toBe(5);
  await undo(page);
  await expect(page.getByTestId("goal-counted-row")).toHaveCount(2);
  expect(await stored(page, goal.id)).toEqual(values(goal));
});

test("from « fait » to a counted one: nothing changes before the number", async ({ page }) => {
  await signInReady(page);
  const goal = await seedBareGoal(page, { targetKind: "done", metric: null, targetCount: null });
  await openOffline(page, goal);
  const sheet = await openField(page, "follow");
  await sheet.getByTestId("goal-type-domain_count").tap();
  await sheet.getByTestId("goal-metric-recipes").tap();
  await expect(status(page)).toContainText(
    said("progression.goals.follow.kept", { follow: t("progression.goals.type.done") }),
  );
  await close(page);
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toHaveCount(0);
  expect(await outboxIds(page, "goalOutbox")).toEqual([]);

  await openField(page, "follow");
  await sheet.getByTestId("goal-type-checkin_count").tap();
  // Typed, then the sheet closed: the number counts.
  await sheet.getByTestId("goal-target").fill("6");
  await page.keyboard.press("Escape");
  await expect(toast(page)).toContainText(t("edit.saved.follow"));
  expect(await stored(page, goal.id)).toEqual({
    ...values(goal),
    targetKind: "checkin_count",
    targetCount: 6,
  });
  await expect(progress(page)).toHaveText(
    said("progression.goals.progress", { count: "0", target: "6" }),
  );
});

test("an edit undone celebrates nothing; the goal is celebrated once really reached", async ({
  page,
}) => {
  await signInReady(page);
  const goal = await seedBareGoal(page, {
    targetKind: "checkin_count",
    metric: null,
    targetCount: 2,
  });
  await open(page, goal);
  const checkin = async () => {
    await page.getByTestId("goal-checkin-add").tap();
    await page.getByTestId("goal-checkin-submit").tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await checkin();
  await expect(progress(page)).toHaveText(
    said("progression.goals.progress", { count: "1", target: "2" }),
  );

  const sheet = await openField(page, "follow");
  await sheet.getByTestId("goal-target").fill("1");
  await close(page);
  await expect(progress(page)).toHaveText(
    said("progression.goals.result.reached", { count: "1", target: "1" }),
  );
  await undo(page);
  await expect.poll(() => stored(page, goal.id)).toEqual(values(goal));
  await expect(toast(page)).toHaveCount(0);
  await expect(celebration(page)).toHaveCount(0);

  await checkin();
  await expect(celebration(page)).toContainText(
    said("celebration.goalReached", { title: goal.title }),
  );
});

test("a check-in removed, and the goal archived or deleted, each with « Annuler »", async ({
  page,
}) => {
  await signInReady(page);
  const goal = await seedFullGoal(page, {
    targetKind: "checkin_count",
    metric: null,
    targetCount: 2,
  });
  await openOffline(page, goal);
  await page.getByTestId("goal-checkin-add").tap();
  await page.getByTestId("goal-checkin-submit").tap();
  await expect(page.getByTestId("goal-checkin-row")).toHaveCount(1);
  await page.getByTestId("goal-checkin-remove").tap();
  await expect(page.getByTestId("goal-checkin-row")).toHaveCount(0);
  await undo(page);
  await expect(page.getByTestId("goal-checkin-row")).toHaveCount(1);
  expect(await readStore(page, "goalCheckins", "rows")).toMatchObject([{ deletedAt: null }]);

  await page.getByTestId("goal-archive").tap();
  await expect(toast(page)).toContainText(t("progression.goals.archivedDone"));
  await expect(page.getByTestId("goal-archived-note")).toBeVisible();
  // Archived, it is still edited, as with the form.
  await typeInField(page, "title", "Lire, un jour");
  await leaveField(page, "enter");
  await expect(toast(page)).toContainText(t("edit.saved.title"));
  expect(await stored(page, goal.id)).toMatchObject({ title: "Lire, un jour", status: "archived" });
  await page.getByTestId("goal-reactivate").tap();
  await expect(page.getByTestId("goal-archived-note")).toHaveCount(0);

  await page.getByTestId("goal-delete").tap();
  await expect(page.getByTestId("goal-gone")).toHaveText(t("progression.goals.detail.deleted"));
  await undo(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lire, un jour");
});

test("nothing changed writes nothing", async ({ page }) => {
  await signInReady(page);
  const goal = await seedFullGoal(page);
  await openOffline(page, goal);
  for (const field of ["title", "reflection"]) {
    await openField(page, field);
    await leaveField(page, "escape");
    await expect(input(page)).toHaveCount(0);
  }
  await (await openField(page, "period")).getByTestId("goal-period-month").tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const sheet = await openField(page, "follow");
  await sheet.getByTestId("goal-target").focus();
  await close(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toast(page)).toHaveCount(0);
  expect(await outboxIds(page, "goalOutbox")).toEqual([]);
});

test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
  test.slow();
  await signInReady(page);
  const check = (where: string) =>
    test.step(where, async () => {
      await expectNoSeriousA11yViolations(page);
      await expectTargets(page);
    });
  await open(page, await seedBareGoal(page));
  await expectApart(page, "bare");
  await check("bare");
  const goal = await seedFullGoal(page, {
    periodKind: "custom",
    startDate: "2026-03-01",
    endDate: "2026-04-15",
  });
  await open(page, goal);
  await expectApart(page, "full");
  await check("full");
  await openField(page, "reflection");
  await expectApart(page, "réflexion open");
  await check("réflexion open");
  await leaveField(page, "escape");
  const period = await openField(page, "period");
  await period.getByTestId("goal-end").fill("");
  await period.getByTestId("goal-start").focus();
  await expect(status(page)).toContainText(t("progression.goals.period.twoDates"));
  await check("« Période », a date missing");
  await close(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await openField(page, "follow");
  await check("« Comment suivre »");
});

for (const { width, percent } of [
  { width: 320, percent: 100 },
  { width: 390, percent: 200 },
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
    await seedFinished(page);
    await open(page, await seedBareGoal(page, { title: "Rétrospective cinématographique" }));
    await setScreen(page, width, percent);
    await expect(page.getByTestId("goal-counted-row")).toHaveCount(2);
    await check("bare");
    const goal = await seedFullGoal(page, {
      title: "Relire les encyclopédies anticonstitutionnellement",
      periodKind: "custom",
      startDate: "2025-09-17",
      endDate: "2026-09-24",
    });
    await open(page, goal);
    await setScreen(page, width, percent);
    await check("full");
    await openField(page, "reflection");
    await check("réflexion open");
    await leaveField(page, "escape");
    const period = await openField(page, "period");
    await period.getByTestId("goal-end").fill("");
    await period.getByTestId("goal-start").focus();
    await expectWhole(page, "« Période », a date missing");
    await close(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openField(page, "follow");
    await expectWhole(page, "« Comment suivre »");
  });
}

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("each field is found, changed, left and undone", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const goal = await seedFullGoal(page);
    await open(page, goal);
    const change = (name: string, keys: () => Promise<void>) =>
      test.step(name, async () => {
        await tabTo(page, button(name));
        await page.keyboard.press("Enter");
        await keys();
        await expectFocusOn(page, button(name));
        await expect(toast(page)).toBeVisible();
        expect(await stored(page, goal.id)).not.toEqual(values(goal));
        await tabTo(page, "[data-testid=undo-toast-action]");
        await page.keyboard.press("Enter");
        await expect.poll(() => stored(page, goal.id)).toEqual(values(goal));
        await expect(toast(page)).toHaveCount(0);
      });

    await change("title", async () => {
      await page.keyboard.type(", encore");
      await page.keyboard.press("Enter");
    });
    await change("reflection", async () => {
      await page.keyboard.type(" Encore !");
      await page.keyboard.press("Escape");
    });
    await change("period", async () => {
      await tabTo(page, "[data-testid=goal-period-year]");
      await page.keyboard.press("Enter");
    });
    await change("follow", async () => {
      await tabTo(page, "[data-testid=goal-target]");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("12");
      await page.keyboard.press("Escape");
    });
  });
});
