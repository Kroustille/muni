import { expect, test, type Page } from "@playwright/test";
import { PHONE, createProject, signInReady, t, undoToast } from "./code-projects-helpers";

test.use(PHONE);

/** The device's calendar day `offset` days from today (`YYYY-MM-DD`). */
function dayKey(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** « 1er déc. » / « 9 déc. » (« 9 déc. 2025 » another year), as `formatCalendarDateFr`. */
function shortDate(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const sameYear = String(year) === dayKey(0).slice(0, 4);
  const text = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, date)));
  return date === 1 ? text.replace(/^1 /, "1er ") : text;
}

const dayRows = (page: Page) => page.getByTestId("project-day-row");
const dayRow = (page: Page, day: string) =>
  page.locator(`[data-testid=project-day-row][data-day="${day}"]`);
const daySheet = (page: Page) => page.getByTestId("project-day-sheet");

test("past days, notes, removal with undo, and an offline reload (020 US2)", async ({
  page,
  context,
}) => {
  const today = dayKey(0);
  const yesterday = dayKey(-1);
  const tenDaysAgo = dayKey(-10);
  const thisMonth = (days: string[]) =>
    days.filter((day) => day.slice(0, 7) === today.slice(0, 7)).length;

  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Carnet" });
  await expect(page.getByRole("heading", { level: 1, name: "Carnet" })).toBeVisible();
  await expect(page.getByTestId("project-history-empty")).toHaveText(
    t("codeProjects.page.emptyHistory"),
  );
  await expect(page.getByTestId("project-summary")).toHaveCount(0);

  // « Hier » in one tap.
  const yesterdayButton = page.getByTestId("project-yesterday");
  await expect(yesterdayButton).toHaveAttribute("aria-pressed", "false");
  await yesterdayButton.click();
  await expect(yesterdayButton).toHaveAttribute("aria-pressed", "true");
  await expect(undoToast(page)).toContainText(t("codeProjects.toast.recordedYesterday"));
  await expect(dayRows(page)).toHaveCount(1);
  await expect(dayRow(page, yesterday)).toContainText("hier");
  await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "false");

  // « Autre jour… »: never tomorrow; ten days ago, then a note on it.
  await page.getByTestId("project-other-day").click();
  const picker = page.getByTestId("project-day-picker");
  const input = picker.getByTestId("project-day-input");
  await expect(input).toHaveValue(yesterday);
  await expect(input).toHaveAttribute("max", today);
  await expect(picker.getByTestId("project-day-picker-confirm")).toHaveText(
    t("codeProjects.dayPicker.seeNote"),
  );
  await input.fill(dayKey(1));
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(picker.getByRole("alert")).toHaveText(t("codeProjects.dayPicker.future"));
  await input.fill(tenDaysAgo);
  await expect(picker.getByTestId("project-day-picker-confirm")).toHaveText(
    t("codeProjects.dayPicker.confirm"),
  );
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(picker).toHaveCount(0);
  await expect(undoToast(page)).toContainText(
    t("codeProjects.toast.recordedDay").replace("{date}", shortDate(tenDaysAgo)),
  );
  await expect(dayRows(page)).toHaveCount(2);
  await expect(page.getByTestId("project-summary")).toHaveText(
    thisMonth([yesterday, tenDaysAgo]) === 0
      ? "2 jours d'avancée"
      : `2 jours d'avancée, dont ${thisMonth([yesterday, tenDaysAgo])} ce mois-ci`,
  );

  await dayRow(page, tenDaysAgo).click();
  await expect(daySheet(page)).toBeVisible();
  await daySheet(page).getByTestId("project-note-input").fill("refonte du login");
  await daySheet(page).getByTestId("project-note-save").click();
  await expect(daySheet(page)).toHaveCount(0);
  await expect(dayRow(page, tenDaysAgo)).toContainText("refonte du login");

  // Picking a recorded day again opens it.
  await page.getByTestId("project-other-day").click();
  await expect(picker.getByTestId("project-day-input")).toHaveValue(yesterday);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(daySheet(page)).toBeVisible();
  await expect(daySheet(page).getByRole("heading")).toHaveText("Hier");

  // Remove with undo, then remove for good.
  await daySheet(page).getByTestId("project-day-remove").click();
  await expect(daySheet(page)).toHaveCount(0);
  await expect(undoToast(page)).toContainText(t("codeProjects.toast.removed"));
  await expect(dayRows(page)).toHaveCount(1);
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(dayRows(page)).toHaveCount(2);
  await expect(yesterdayButton).toHaveAttribute("aria-pressed", "true");
  await yesterdayButton.click();
  await daySheet(page).getByTestId("project-day-remove").click();
  await expect(dayRows(page)).toHaveCount(1);
  await expect(yesterdayButton).toHaveAttribute("aria-pressed", "false");

  // A removed day recorded again brings its note back.
  await dayRow(page, tenDaysAgo).click();
  await daySheet(page).getByTestId("project-day-remove").click();
  await expect(dayRows(page)).toHaveCount(0);
  await page.getByTestId("project-other-day").click();
  await picker.getByTestId("project-day-input").fill(tenDaysAgo);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(dayRow(page, tenDaysAgo)).toContainText("refonte du login");
  await page.getByTestId("project-today").click();
  await expect(dayRows(page)).toHaveCount(2);

  // Everything is on the device: an offline reload shows the same days.
  await page.reload();
  await expect(dayRows(page)).toHaveCount(2);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(dayRows(page)).toHaveCount(2);
    await expect(dayRow(page, tenDaysAgo)).toContainText("refonte du login");
    await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
  } finally {
    await context.setOffline(false);
  }
});

test("a long history shows 60 days at a time", async ({ page }) => {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  const projectId = new URL(page.url()).pathname.split("/").pop()!;
  await seedProgress(
    page,
    projectId,
    Array.from({ length: 70 }, (_, n) => dayKey(-n)),
  );
  await page.reload();
  await expect(dayRows(page)).toHaveCount(60);
  await page.getByTestId("project-days-more").click();
  await expect(dayRows(page)).toHaveCount(70);
  await expect(page.getByTestId("project-days-more")).toHaveCount(0);
  await expect(page.getByTestId("project-summary")).toContainText("70 jours d'avancée");
});

/** Writes progress rows straight into the device store (no outbox: they stay on this device). */
async function seedProgress(page: Page, projectId: string, days: string[]): Promise<void> {
  await page.evaluate(
    async ({ projectId: project, days: list }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("codeProgress", "readwrite");
        for (const day of list) {
          tx.objectStore("codeProgress").put({
            id: crypto.randomUUID(),
            projectId: project,
            progressOn: day,
            note: null,
            createdAt: `${day}T12:00:00.000Z`,
            deletedAt: null,
            fieldsUpdatedAt: {},
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { projectId, days },
  );
}
