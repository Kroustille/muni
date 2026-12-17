import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  PHONE,
  createProject,
  localDay,
  openSecondDevice,
  projectRow,
  signInReady,
  t,
} from "./code-projects-helpers";
import {
  SYNC_WITHIN_MS,
  addIdeaOnPage,
  ideaMenuAction,
  openIdeaRow,
  openIdeaTitles,
  pullIdeas,
} from "./project-ideas-page-helpers";

/**
 * 024 on two devices left open: what one device adds, reorders or realizes shows on the other
 * at its next sync run (here the one a return to the foreground starts), without a reload.
 */

test.use(PHONE);

const CSV = "Export CSV des lectures";
const TRI = "Tri par date dans les souvenirs";
const SOMBRE = "Mode sombre des couvertures";
const TODAY = localDay(0);

const todayRow = (page: Page, name: string): Locator =>
  page
    .getByTestId("today-project-row")
    .filter({ has: page.getByRole("link", { name: new RegExp(`^${name}`) }) });

/** The app comes back to the foreground: the sync scheduler runs (no reload, no navigation). */
async function backToForeground(page: Page): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

/** A computer window clicked back into: `focus` on window, no visibilitychange. */
async function windowFocus(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

/** Retries `check` until it passes, bringing the device back to the foreground before each try. */
async function afterNextSync(page: Page, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await backToForeground(page);
    await check();
  }).toPass({ timeout: SYNC_WITHIN_MS });
}

test("ideas added, reordered and realized on one device show on the other one left open", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  const projectUrl = page.url();
  await addIdeaOnPage(page, CSV);
  await expect(async () => {
    expect((await pullIdeas(page)).map((idea) => idea.title)).toEqual([CSV]);
  }).toPass({ timeout: SYNC_WITHIN_MS });

  const other = await openSecondDevice(browser, page);
  await other.goto("/projects");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await other.goto(projectUrl);
  await expect(async () => {
    await other.reload();
    await expect(openIdeaRow(other, CSV)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });

  // The project page, left open on the other device.
  await addIdeaOnPage(page, TRI);
  await ideaMenuAction(page, TRI, "moveToTop");
  await openIdeaRow(page, CSV).getByTestId("project-idea-realize").click();
  await expect(async () => {
    const ideas = await pullIdeas(page);
    expect(ideas.find((idea) => idea.title === CSV)).toMatchObject({
      status: "realized",
      realized_on: TODAY,
    });
    expect(ideas.find((idea) => idea.title === TRI)?.status).toBe("open");
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await afterNextSync(other, async () => {
    expect(await openIdeaTitles(other)).toEqual([TRI]);
    await expect(
      other
        .locator(`[data-testid="project-day"][data-day="${TODAY}"]`)
        .getByTestId("project-day-idea"),
    ).toHaveText([CSV], { timeout: 1_000 });
    await expect(other.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true", {
      timeout: 1_000,
    });
  });

  // The projects list, left open on the other device: its glance follows a new top idea.
  await other.goto("/projects");
  await expect(projectRow(other, "Muni").getByTestId("project-row-ideas")).toHaveText(
    t("projectIdeas.glance.countNext_one").replace("{count}", "1").replace("{title}", TRI),
  );
  await addIdeaOnPage(page, SOMBRE);
  await ideaMenuAction(page, SOMBRE, "moveToTop");
  await expect(async () => {
    expect((await pullIdeas(page)).filter((idea) => idea.status === "open")).toHaveLength(2);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await afterNextSync(other, async () => {
    await expect(projectRow(other, "Muni").getByTestId("project-row-ideas")).toHaveText(
      t("projectIdeas.glance.countNext_other").replace("{count}", "2").replace("{title}", SOMBRE),
      { timeout: 1_000 },
    );
  });

  // Aujourd'hui, left open on the other device: « Prochaine » follows too.
  await other.goto("/");
  await expect(todayRow(other, "Muni").getByTestId("today-project-next")).toHaveText(
    t("projectIdeas.glance.next").replace("{title}", SOMBRE),
  );
  const rankOfTri = async () =>
    (await pullIdeas(page)).find((idea) => idea.title === TRI)?.project_rank;
  const triBefore = await rankOfTri();
  await ideaMenuAction(page, TRI, "moveToTop");
  await expect(async () => {
    expect(await rankOfTri()).not.toBe(triBefore);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await afterNextSync(other, async () => {
    await expect(todayRow(other, "Muni").getByTestId("today-project-next")).toHaveText(
      t("projectIdeas.glance.next").replace("{title}", TRI),
      { timeout: 1_000 },
    );
  });
  await other.context().close();
});

test("an idea added on one device shows on the other one when its window gets focus back", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  const projectUrl = page.url();
  const other = await openSecondDevice(browser, page);
  await other.goto("/projects");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await other.goto(projectUrl);
  await expect(async () => {
    await other.reload();
    await expect(other.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: SYNC_WITHIN_MS });

  await addIdeaOnPage(page, CSV);
  await expect(async () => {
    expect((await pullIdeas(page)).map((idea) => idea.title)).toEqual([CSV]);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(async () => {
    await windowFocus(other);
    expect(await openIdeaTitles(other)).toEqual([CSV]);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await other.context().close();
});
