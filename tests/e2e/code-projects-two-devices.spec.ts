import { expect, test } from "@playwright/test";
import {
  PHONE,
  createProject,
  openSecondDevice,
  projectRow,
  pullCodeProjects,
  signInReady,
} from "./code-projects-helpers";

test.use(PHONE);

const SYNC_WITHIN_MS = 20_000;

test("two devices record the same project and day offline: one day everywhere (SC-003)", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Carnet" });
  await expect(page.getByRole("heading", { level: 1, name: "Carnet" })).toBeVisible();
  const projectUrl = page.url();
  await expect(async () => {
    expect((await pullCodeProjects(page)).projects.map((row) => row.name)).toEqual(["Carnet"]);
  }).toPass({ timeout: SYNC_WITHIN_MS });

  const other = await openSecondDevice(browser, page);
  await other.goto("/projects");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect(async () => {
    await other.reload();
    await expect(projectRow(other, "Carnet")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await other.goto(projectUrl);
  await expect(other.getByTestId("project-today")).toHaveAttribute("aria-pressed", "false");

  // Both offline, both tap « Avancé aujourd'hui », one adds a note.
  await page.context().setOffline(true);
  await other.context().setOffline(true);
  await page.getByTestId("project-today").click();
  await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
  await other.getByTestId("project-today").click();
  await expect(other.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
  await other.getByTestId("project-today-note").click();
  await other.getByTestId("project-note-input").fill("refonte du login");
  await other.getByTestId("project-note-save").click();
  await expect(other.getByTestId("project-today-note")).toHaveText("refonte du login");

  await page.context().setOffline(false);
  await other.context().setOffline(false);

  await expect(async () => {
    const { progress } = await pullCodeProjects(page);
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({ note: "refonte du login", deleted_at: null });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("project-today-note")).toHaveText("refonte du login", {
      timeout: 1_000,
    });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await other.reload();
  await expect(other.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
  await expect(other.getByTestId("project-today-note")).toHaveText("refonte du login");
  await expect(other.getByTestId("project-day-row")).toHaveCount(1);
  await expect(page.getByTestId("project-day-row")).toHaveCount(1);
  await other.context().close();
});
