import { expect, test, type Page } from "@playwright/test";

import { signIn, t } from "./list-helpers";

/**
 * 015 US4 (T1554): Ce jour-là. The card is `OnThisDayCard` (src/components/memories/
 * on-this-day-card.tsx); 016 places it on Aujourd'hui under the capture field, where the
 * Aujourd'hui work leaves a placeholder slot (`src/components/today/on-this-day-slot.tsx`).
 */

const card = (page: Page) => page.getByTestId("on-this-day-card");
const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");
const toggle = (page: Page) => page.getByTestId("settings-on-this-day");

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

/** Today's month and day in a previous year (Paris), and how many years back that is. */
async function sameDayInAPreviousYear(page: Page): Promise<{ date: string; years: number }> {
  return page.evaluate(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const [year, monthDay] = [Number(today.slice(0, 4)), today.slice(5)];
    // A 29 February only exists every four years.
    const years = monthDay === "02-29" ? 4 : 1;
    return { date: `${year - years}-${monthDay}`, years };
  });
}

async function addSouvenir(page: Page, title: string, date: string, body: string): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await souvenirSheet(page).getByLabel(t("memories.field.date")).fill(date);
  await souvenirSheet(page).getByLabel(t("memories.field.body")).fill(body);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
  await expect(page.getByTestId("souvenir-card").filter({ hasText: title })).toBeVisible();
}

/** Reads one record of the device-local `muni` IndexedDB (undefined when absent). */
function readLocal(page: Page, store: string, key: string): Promise<unknown> {
  return page.evaluate(
    ([storeName, recordKey]) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction(storeName, "readonly")
            .objectStore(storeName)
            .get(recordKey);
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result);
          };
          request.onerror = () => reject(request.error);
        };
      }),
    [store, key] as const,
  );
}

async function setOnThisDay(page: Page, enabled: boolean): Promise<void> {
  await page.goto("/settings");
  await expect(toggle(page)).toBeEnabled();
  if ((await toggle(page).getAttribute("aria-checked")) !== String(enabled)) {
    await toggle(page).click();
  }
  await expect(toggle(page)).toHaveAttribute("aria-checked", String(enabled));
  // The switch flips before the write lands: leave only once it is saved.
  await expect
    .poll(
      async () =>
        (
          (await readLocal(page, "memoriesPrefs", "prefs")) as
            { onThisDayEnabled?: boolean } | undefined
        )?.onThisDayEnabled,
    )
    .toBe(enabled);
}

test("Réglages: « Afficher Ce jour-là » is on by default and stays as set after a reload", async ({
  page,
}) => {
  await signInReady(page);
  await page.goto("/settings");
  await expect(page.getByRole("switch", { name: t("settings.onThisDay.label") })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  await setOnThisDay(page, false);
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-checked", "false");

  await setOnThisDay(page, true);
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-checked", "true");
});

test("Ce jour-là: a souvenir from this day last year shows on Aujourd'hui, stays hidden once dismissed, and never shows when switched off", async ({
  page,
}) => {
  await signInReady(page);
  await page.goto("/");
  await expect(page.getByTestId("today-capture")).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  const { date, years } = await sameDayInAPreviousYear(page);
  const title = "Marché de Noël à Strasbourg";
  await addSouvenir(page, title, date, "Vin chaud, bredele et la cathédrale illuminée.");
  // A souvenir from today must not come back as « Ce jour-là ».
  await addSouvenir(
    page,
    "Café en terrasse",
    await page.evaluate(() =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
    ),
    "Premier soleil.",
  );

  await page.goto("/");
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByTestId("on-this-day-surtitle")).toContainText(
    years === 1 ? "il y a 1 an" : `il y a ${years} ans`,
    { ignoreCase: true },
  );
  await expect(card(page)).toContainText(title);
  await expect(card(page)).toContainText("Vin chaud");
  await expect(card(page)).not.toContainText("Café en terrasse");

  // The entry opens the souvenir.
  await card(page).getByTestId("on-this-day-entry").click();
  await expect(page).toHaveURL(/\/souvenirs\/[^/]+$/);
  await page.goto("/");

  await card(page)
    .getByRole("button", { name: t("memories.onThisDay.dismiss") })
    .click();
  await expect(card(page)).toHaveCount(0);
  // The card hides at once; the dismissal is written just after. Reload only once it is saved.
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
  );
  await expect.poll(() => readLocal(page, "onThisDayDismissal", today)).toBeDefined();
  await page.reload();
  await expect(page.getByTestId("today-capture")).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  // Undismiss by clearing today's dismissal (as tomorrow would), then switch it off.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("onThisDayDismissal", "readwrite");
          tx.objectStore("onThisDayDismissal").clear();
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await expect(card(page)).toBeVisible();

  await setOnThisDay(page, false);
  await page.goto("/");
  await expect(page.getByTestId("today-capture")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});
