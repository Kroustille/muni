import { expect, test, type Page } from "@playwright/test";

import { openListTab, row } from "./list-row-helpers";
import { signIn, t } from "./list-helpers";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/**
 * 021 US3 (SC-008): an old idea comes back on Aujourd'hui, at most one a day, with « Réalisée »,
 * « Archiver » and « Plus tard ». The clock is fixed and moved day by day; no notification.
 */

test.use({ viewport: { width: 390, height: 844 } });

const DAY_MS = 86_400_000;
const card = (page: Page) => page.getByTestId("today-idea-resurfacing");
const cancel = (page: Page) => page.getByRole("button", { name: t("action.cancel"), exact: true });

/** An idea noted `age` days before today (Paris), in the given state. */
function idea(text: string, age: number, extra: { status?: string; deleted?: boolean } = {}) {
  const createdAt = `${parisDateKey(-age)}T10:00:00.000Z`;
  const item = buildItem(
    {
      type: "idea",
      title: text.split("\n")[0]!,
      notes: text,
      status: (extra.status ?? "open") as "open",
      createdAt,
    },
    { title: createdAt, notes: createdAt, status: createdAt },
  );
  return extra.deleted === true ? { ...item, deletedAt: createdAt } : item;
}

/**
 * Aujourd'hui has read its blocks. The fake clock also fakes `performance` (no marks), so this
 * reads the screen's `data-today-ready` attribute instead of `muni:today-ready`.
 */
async function todayReady(page: Page): Promise<void> {
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
}

/** Aujourd'hui on day `offset` (0 = the real today): a fixed clock, then a fresh load. */
async function openOnDay(page: Page, start: number, offset: number): Promise<void> {
  await page.clock.setFixedTime(new Date(start + offset * DAY_MS));
  await page.goto("/");
  await todayReady(page);
}

test("an old idea comes back once a day; « Plus tard », the rest days, « Réalisée » and « Annuler »", async ({
  page,
}) => {
  // Muni never asks for notifications (FR-041): count every request.
  await page.addInitScript(() => {
    const counted = window as unknown as { __notificationRequests: number };
    counted.__notificationRequests = 0;
    if ("Notification" in window) {
      const original = Notification.requestPermission.bind(Notification);
      Notification.requestPermission = ((...args: Parameters<typeof original>) => {
        counted.__notificationRequests += 1;
        return original(...args);
      }) as typeof Notification.requestPermission;
    }
  });
  await signIn(page);
  await waitForTodayReady(page);
  const start = Date.now();

  const lake = "Essayer la randonnée du lac\nen partant tôt pour voir le lever du soleil";
  const pottery = "Cours de poterie le samedi matin";
  await seedLocal(page, {
    items: [
      idea("Trop récente pour revenir", 10),
      idea(pottery, 35),
      idea(lake, 50),
      idea("Déjà réalisée", 40, { status: "realized" }),
      idea("Supprimée", 60, { deleted: true }),
    ],
  });

  // Day 0: the 50-day idea, claimed; the same one after a reload.
  await openOnDay(page, start, 0);
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole("heading", { level: 2 })).toHaveText(
    "Il y a un mois, tu as noté…",
  );
  const text = card(page).getByTestId("today-idea-resurfacing-text");
  await expect(text).toHaveText(lake);
  await expect(text).toHaveAttribute("href", /^\/items\//);
  await page.reload();
  await todayReady(page);
  await expect(card(page).getByTestId("today-idea-resurfacing-text")).toHaveText(lake);

  // « Plus tard »: the card leaves, the toast says so, and nothing else comes back today.
  await card(page).getByTestId("today-idea-resurfacing-later").click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText(t("ideas.resurface.laterToast"))).toBeVisible();
  await page.reload();
  await todayReady(page);
  await expect(card(page)).toHaveCount(0);

  // Two rest days.
  for (const offset of [1, 2]) {
    await openOnDay(page, start, offset);
    await expect(card(page)).toHaveCount(0);
  }

  // Day 3: another idea, not the snoozed one.
  await openOnDay(page, start, 3);
  await expect(card(page).getByTestId("today-idea-resurfacing-text")).toHaveText(pottery);

  // « Réalisée »: the card leaves; « Annuler » brings it back.
  await card(page).getByTestId("today-idea-resurfacing-realize").click();
  await expect(card(page)).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: `« ${pottery} » : ${t("status.realized")}` }),
  ).toBeVisible();
  await cancel(page).click();
  await expect(card(page).getByTestId("today-idea-resurfacing-text")).toHaveText(pottery);

  // Realised for good: one « Idée réalisée » (US4), and it is in « Réalisées ».
  await card(page).getByTestId("today-idea-resurfacing-realize").click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("celebration-toast")).toContainText(
    t("celebration.ideaRealized").replace("{title}", pottery),
    { timeout: 15_000 },
  );
  await page.goto("/lists/ideas");
  await openListTab(page, "realized");
  await expect(row(page, pottery)).toBeVisible();

  const requests = await page.evaluate(
    () => (window as unknown as { __notificationRequests: number }).__notificationRequests,
  );
  expect(requests).toBe(0);
});

test("« Archiver » sends the idea to « Archivées », with « Annuler »", async ({ page }) => {
  await signIn(page);
  await waitForTodayReady(page);
  const text = "Apprendre à faire du pain au levain";
  await seedLocal(page, { items: [idea(text, 30)] });
  await page.reload();
  await waitForTodayReady(page);

  await card(page).getByTestId("today-idea-resurfacing-archive").click();
  await expect(card(page)).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: `« ${text} » : ${t("status.archived")}` }),
  ).toBeVisible();
  await cancel(page).click();
  await expect(card(page)).toBeVisible();
  await card(page).getByTestId("today-idea-resurfacing-archive").click();
  await expect(card(page)).toHaveCount(0);

  await page.goto("/lists/ideas");
  await openListTab(page, "archived");
  await expect(row(page, text)).toBeVisible();
});
