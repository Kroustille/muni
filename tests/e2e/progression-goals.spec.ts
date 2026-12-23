import { expect, test, type Locator, type Page } from "@playwright/test";

import { openItem, openList, selectors, signIn, t } from "./list-helpers";
import { seedItems } from "./list-row-helpers";

/**
 * 015 US3 (T1547): calm personal goals. Auto-counted goals fill themselves from what is
 * already logged, manual goals move with check-ins (offline too), the year's reading goal
 * shows as an annual goal, archived goals leave the active list. Writes are local first;
 * routes only change while online (015 e2e rules).
 */
test.use({ viewport: { width: 390, height: 844 } });

/** A celebration waits for the one before it (4 s each, one at a time). */
const QUEUED_TOAST_MS = 12_000;

type GoalFields = {
  title: string;
  period?: "week" | "month" | "quarter" | "year" | "custom";
  /** Custom period bounds (YYYY-MM-DD). */
  dates?: { start: string; end: string };
  type?: "domain_count" | "checkin_count" | "done";
  metric?: "books" | "movies" | "recipes" | "souvenirs";
  target?: number;
};

const progress = (count: number, target: number): string =>
  t("progression.goals.progress")
    .replace("{count}", String(count))
    .replace("{target}", String(target));

/** Calendar day in Europe/Paris, `daysAgo` days before today (YYYY-MM-DD). */
const parisDay = (daysAgo: number): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(
    new Date(Date.now() - daysAgo * 86_400_000),
  );

const goalCard = (scope: Page | Locator, title: string): Locator =>
  scope.getByTestId("goal-card").filter({ hasText: title });

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

async function openGoals(page: Page): Promise<void> {
  await page.goto("/progression");
  await expect(
    page.locator("[data-testid=goal-card], [data-testid=progression-goals-empty]").first(),
  ).toBeVisible({ timeout: 15_000 });
}

/** « Nouvel objectif » → form → detail of the saved goal; returns its id. */
async function createGoal(page: Page, fields: GoalFields): Promise<string> {
  await openGoals(page);
  await page
    .locator("[data-testid=goal-new]:visible, [data-testid=goal-new-empty]")
    .first()
    .click();
  await expect(page).toHaveURL(/\/progression\/objectifs\/nouveau$/);
  await page.getByTestId("goal-title").fill(fields.title);
  if (fields.period) await page.getByTestId(`goal-period-${fields.period}`).click();
  if (fields.dates) {
    await page.getByTestId("goal-start").fill(fields.dates.start);
    await page.getByTestId("goal-end").fill(fields.dates.end);
  }
  if (fields.type) await page.getByTestId(`goal-type-${fields.type}`).click();
  if (fields.metric) await page.getByTestId(`goal-metric-${fields.metric}`).click();
  if (fields.target !== undefined)
    await page.getByTestId("goal-target").fill(String(fields.target));
  await page.getByTestId("goal-submit").click();
  await expect(page).toHaveURL(/\/progression\/objectifs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: fields.title })).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop()!;
}

/** Read-mode status tabs of the item detail page (016 US6). */
async function markBookRead(page: Page, title: string): Promise<void> {
  await openList(page, "books");
  await openItem(page, title);
  await page.getByTestId("detail-status").getByRole("tab", { name: selectors.statusRead }).click();
  await expect(page.getByTestId("detail-status-chip")).toContainText(
    selectors.statusRead.split(" ")[0]!,
  );
}

async function addCheckin(page: Page, note?: string): Promise<void> {
  await page.getByTestId("goal-checkin-add").click();
  const sheet = page.getByTestId("goal-checkin-sheet");
  await expect(sheet).toBeVisible();
  if (note) await sheet.getByTestId("goal-checkin-note").fill(note);
  await sheet.getByTestId("goal-checkin-submit").click();
  // The sheet closes only after the local write.
  await expect(sheet).toHaveCount(0);
}

test("a books goal fills itself when a book is marked Lu", async ({ page }) => {
  await signInReady(page);
  await seedItems(page, [{ type: "book", title: "La Vie devant soi", status: "to_read" }]);
  await openGoals(page);
  await expect(page.getByTestId("progression-goals-empty")).toHaveText(
    t("progression.goals.empty"),
  );

  const title = "Lire 3 livres ce mois-ci";
  await createGoal(page, { title, period: "month", metric: "books", target: 3 });
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(0, 3));
  await expect(page.getByTestId("goal-counted")).toContainText(
    t("progression.goals.detail.countedEmpty"),
  );

  await markBookRead(page, "La Vie devant soi");

  await openGoals(page);
  const card = goalCard(page.getByTestId("goal-section-active"), title);
  await expect(card.getByTestId("goal-card-progress")).toHaveText(progress(1, 3));
  await expect(card.getByTestId("goal-progress-bar")).toHaveAttribute("aria-valuenow", "1");
  await card.click();
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(1, 3));
  await expect(page.getByTestId("goal-counted-row")).toHaveCount(1);
  await expect(page.getByTestId("goal-counted-row")).toContainText("La Vie devant soi");
});

test("reaching a goal celebrates once and joins the Fil de vie", async ({ page }) => {
  await signInReady(page);
  await seedItems(page, [{ type: "book", title: "Kiffe kiffe demain", status: "to_read" }]);
  const title = "Lire 1 livre cette semaine";
  const id = await createGoal(page, { title, period: "week", metric: "books", target: 1 });

  await markBookRead(page, "Kiffe kiffe demain");
  await expect(page.getByTestId("celebration-toast")).toContainText(
    t("celebration.goalReached").replace("{title}", title),
    { timeout: QUEUED_TOAST_MS },
  );

  await page.goto("/souvenirs");
  await expect(page.locator(`a[href="/progression/objectifs/${id}"]`)).toBeVisible({
    timeout: 15_000,
  });

  await openGoals(page);
  const card = goalCard(page.getByTestId("goal-section-completed"), title);
  await expect(card.getByTestId("goal-card-progress")).toHaveText(
    t("progression.goals.result.reached").replace("{count}", "1").replace("{target}", "1"),
  );
});

test("a manual goal moves with check-ins, offline too", async ({ page, context }) => {
  await signInReady(page);
  const title = "Courir 3 fois cette semaine";
  await createGoal(page, { title, period: "week", type: "checkin_count", target: 3 });
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(0, 3));

  await context.setOffline(true);
  await addCheckin(page);
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(1, 3));
  await addCheckin(page, "5 km au bord du canal, tranquille.");
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(2, 3));
  await expect(page.getByTestId("goal-checkin-row")).toHaveCount(2);
  await expect(page.getByTestId("goal-checkins")).toContainText("5 km au bord du canal");

  // Removing a check-in is quiet and can be undone.
  await page.getByTestId("goal-checkin-remove").first().click();
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(1, 3));
  await page.getByTestId("undo-toast-action").click();
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(2, 3));
  await context.setOffline(false);

  await page.reload();
  await expect(page.getByTestId("goal-progress")).toHaveText(progress(2, 3));
  await expect(page.getByTestId("goal-checkin-row")).toHaveCount(2);
  await openGoals(page);
  await expect(
    goalCard(page.getByTestId("goal-section-active"), title).getByTestId("goal-card-progress"),
  ).toHaveText(progress(2, 3));
});

test("the year's reading goal shows as an annual goal", async ({ page }) => {
  await signInReady(page);
  await page.goto("/books/insights");
  await page.getByLabel(t("books.insights.goal.target")).fill("2");
  await page.getByRole("button", { name: selectors.actionSave, exact: true }).click();
  // Once saved, the line keeps the saved goal whatever is typed next: the write has landed.
  await page.getByLabel(t("books.insights.goal.target")).fill("3");
  await expect(page.getByText("0 / 2")).toBeVisible();

  await openGoals(page);
  const year = new Date().getFullYear();
  const card = page.locator("[data-testid=goal-card][data-source=annual]");
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId("goal-card-title")).toHaveText(
    t("progression.goals.annual.books_other")
      .replace("{count}", "2")
      .replace("{year}", String(year)),
  );
  await expect(card.getByTestId("goal-annual-badge")).toHaveText(t("progression.goals.annual"));
  await expect(card.getByTestId("goal-card-progress")).toHaveText(progress(0, 2));
  await card.click();
  await expect(page).toHaveURL(/\/books\/insights$/);
});

test("an archived goal leaves the active list and can come back", async ({ page }) => {
  await signInReady(page);
  const title = "Voir 2 films cette semaine";
  await createGoal(page, { title, period: "week", metric: "movies", target: 2 });

  await page.getByTestId("goal-archive").click();
  await expect(page.getByTestId("goal-archived-note")).toBeVisible();
  await expect(page.getByTestId("goal-reactivate")).toBeVisible();

  await openGoals(page);
  await expect(page.getByTestId("goal-section-active")).toHaveCount(0);
  await expect(page.getByTestId("progression-goals-empty")).toBeVisible();
  const toggle = page.getByTestId("goal-archived-toggle");
  await expect(toggle).toHaveText(
    t("progression.goals.section.archived_one").replace("{count}", "1"),
  );
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(goalCard(page, title)).toHaveCount(0);
  await toggle.click();
  const archived = goalCard(page.getByTestId("goal-section-archived"), title);
  await expect(archived).toBeVisible();

  await archived.click();
  await page.getByTestId("goal-reactivate").click();
  await expect(page.getByTestId("goal-archive")).toBeVisible();
  await openGoals(page);
  await expect(goalCard(page.getByTestId("goal-section-active"), title)).toBeVisible();

  // Deleting is quiet text with an undo.
  await goalCard(page, title).click();
  await page.getByTestId("goal-delete").click();
  await expect(page.getByTestId("goal-gone")).toHaveText(t("progression.goals.detail.deleted"));
  await page.getByTestId("undo-toast-action").click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

test("a period that has ended invites a reflection, gently", async ({ page }) => {
  await signInReady(page);
  const title = "Apprendre à faire du pain";
  await createGoal(page, {
    title,
    period: "custom",
    dates: { start: parisDay(7), end: parisDay(1) },
    type: "done",
  });
  const prompt = page.getByTestId("goal-reflection-prompt");
  await expect(prompt).toContainText(t("progression.goals.reflection.prompt"));

  await prompt.getByTestId("goal-reflection-write").click();
  // The text opens where it will be read (028).
  const text = page.getByTestId("goal-reflection").getByTestId("edit-input");
  await expect(text).toBeFocused();
  await expect(prompt).toHaveCount(0);
  await text.fill("Trop ambitieux pour une semaine, je recommence en janvier.");
  await page.getByTestId("edit-ok").click();
  await expect(text).toHaveCount(0);
  await expect(page.getByTestId("goal-reflection")).toContainText("je recommence en janvier");
  await expect(prompt).toHaveCount(0);

  await openGoals(page);
  await expect(goalCard(page.getByTestId("goal-section-ended"), title)).toBeVisible();
});
