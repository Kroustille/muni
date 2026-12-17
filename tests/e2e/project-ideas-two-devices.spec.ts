import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  PHONE,
  createProject,
  localDay,
  openSecondDevice,
  signInReady,
} from "./code-projects-helpers";
import {
  SYNC_WITHIN_MS,
  addIdeaOnPage,
  ideaMenuAction,
  openIdeaRow,
  openIdeaRows,
  pullIdeas,
} from "./project-ideas-page-helpers";

/** 024 US2 scenario 7 (T2426): realize and change the day offline on two devices. */

test.use(PHONE);

const CSV = "Export CSV des lectures";
const TRI = "Tri par date dans les souvenirs";

const TODAY = localDay(0);
const YESTERDAY = localDay(-1);
const TWO_DAYS_AGO = localDay(-2);

const historyDay = (page: Page, day: string): Locator =>
  page.locator(`[data-testid="project-day"][data-day="${day}"]`);

/** Days of the history and the ideas listed on each, newest first. */
async function historyOf(page: Page): Promise<Record<string, string[]>> {
  return page
    .getByTestId("project-day")
    .evaluateAll((days) =>
      Object.fromEntries(
        days.map((day) => [
          day.getAttribute("data-day") ?? "",
          [...day.querySelectorAll("[data-testid=project-day-idea]")].map(
            (link) => link.textContent?.trim() ?? "",
          ),
        ]),
      ),
    );
}

/** « Réalisée un autre jour » (open idea) or « Changer la date » (realized idea) › `day`. */
async function pickDay(page: Page, title: string, action: string, day: string): Promise<void> {
  let row = openIdeaRow(page, title);
  if (action === "changeDay") {
    if ((await page.getByTestId("project-ideas-realized").count()) === 0) {
      await page.getByTestId("project-ideas-realized-toggle").click();
    }
    row = page.getByTestId("project-idea-realized-row").filter({ hasText: title });
  }
  await ideaMenuAction(page, title, action, row);
  const picker = page.getByTestId("project-idea-day-picker");
  await picker.getByTestId("project-day-input").fill(day);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(picker).toHaveCount(0);
}

test("two devices realize and move the same ideas' days offline: the later choice wins, days follow", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  const projectUrl = page.url();
  await page.reload();
  for (const text of [CSV, TRI]) await addIdeaOnPage(page, text);
  // CSV realized yesterday, synced to both devices before they go offline.
  await pickDay(page, CSV, "realizedOtherDay", YESTERDAY);
  await expect(async () => {
    const ideas = await pullIdeas(page);
    expect(ideas.find((idea) => idea.title === CSV)).toMatchObject({
      status: "realized",
      realized_on: YESTERDAY,
    });
    expect(ideas).toHaveLength(2);
  }).toPass({ timeout: SYNC_WITHIN_MS });

  const other = await openSecondDevice(browser, page);
  await other.goto("/projects");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await other.goto(projectUrl);
  await expect(async () => {
    await other.reload();
    await expect(historyDay(other, YESTERDAY)).toHaveCount(1, { timeout: 1_000 });
    await expect(openIdeaRows(other)).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });

  await page.context().setOffline(true);
  await other.context().setOffline(true);
  // CSV: this device moves it to today, then the other one (later) to two days ago.
  await pickDay(page, CSV, "changeDay", TODAY);
  await expect(historyDay(page, TODAY)).toHaveCount(1);
  await pickDay(other, CSV, "changeDay", TWO_DAYS_AGO);
  await expect(historyDay(other, TWO_DAYS_AGO)).toHaveCount(1);
  // TRI: the other device realizes it yesterday, then this one (later) today with the check.
  await pickDay(other, TRI, "realizedOtherDay", YESTERDAY);
  await expect(historyDay(other, YESTERDAY)).toHaveCount(1);
  await openIdeaRow(page, TRI).getByTestId("project-idea-realize").click();
  await expect(openIdeaRows(page)).toHaveCount(0);

  await page.context().setOffline(false);
  await other.context().setOffline(false);

  // One unit per idea, the later write: CSV two days ago, TRI today; yesterday no longer counts.
  const expected = { [TODAY]: [TRI], [TWO_DAYS_AGO]: [CSV] };
  await expect(async () => {
    const ideas = await pullIdeas(page);
    expect(ideas.find((idea) => idea.title === CSV)?.realized_on).toBe(TWO_DAYS_AGO);
    expect(ideas.find((idea) => idea.title === TRI)?.realized_on).toBe(TODAY);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(async () => {
    await page.reload();
    await other.reload();
    await expect(page.getByTestId("project-day")).toHaveCount(2, { timeout: 1_000 });
    await expect(other.getByTestId("project-day")).toHaveCount(2, { timeout: 1_000 });
    expect(await historyOf(page)).toEqual(expected);
    expect(await historyOf(other)).toEqual(expected);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  for (const device of [page, other]) {
    await expect(device.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
    await expect(device.getByTestId("project-yesterday")).toHaveAttribute("aria-pressed", "false");
    await expect(device.getByTestId("project-summary")).toHaveText(/^2 jours d'avancée/);
  }
  await other.context().close();
});
