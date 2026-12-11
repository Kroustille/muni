import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";

/** Projets de code (020) e2e helpers. */

export const t = (key: keyof typeof fr): string => fr[key];

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** Signs in and waits for the service worker, so an offline reload finds the cached page. */
export async function signInReady(page: Page): Promise<string> {
  const email = await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  return email;
}

export async function openSecondDevice(browser: Browser, signedIn: Page): Promise<Page> {
  const context = await browser.newContext({
    ...PHONE,
    storageState: await signedIn.context().storageState(),
  });
  return context.newPage();
}

export const projectRows = (page: Page): Locator => page.getByTestId("project-row");

export const projectRow = (page: Page, name: string): Locator =>
  projectRows(page).filter({ has: page.getByRole("link", { name, exact: true }) });

export const projectSheet = (page: Page): Locator => page.getByTestId("project-sheet");

/** The 5 s « Annuler » toast. */
export const undoToast = (page: Page): Locator =>
  page.getByRole("status").filter({ has: page.getByRole("button", { name: t("action.cancel") }) });

/** « Ajouter » › name (and link) › « Créer ». Online, the project page opens. */
export async function createProject(
  page: Page,
  fields: { name?: string; url?: string },
): Promise<void> {
  await page.getByTestId("projects-add").click();
  const sheet = projectSheet(page);
  await expect(sheet).toBeVisible();
  if (fields.url !== undefined) await sheet.getByTestId("project-url").fill(fields.url);
  if (fields.name !== undefined) await sheet.getByTestId("project-name").fill(fields.name);
  await sheet.getByTestId("project-submit").click();
  await expect(sheet).toHaveCount(0);
}

/** Every request a page makes to another origin than the app's (SC-004). */
export function watchThirdPartyRequests(page: Page, appOrigin: string): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!/^https?:/.test(url)) return;
    if (new URL(url).origin !== appOrigin) seen.push(url);
  });
  return seen;
}

/** Server rows of the account (`/api/sync/code-projects/pull`). */
export async function pullCodeProjects(
  page: Page,
): Promise<{
  projects: { id: string; name: string }[];
  progress: {
    project_id: string;
    progress_on: string;
    note: string | null;
    deleted_at: string | null;
  }[];
}> {
  const response = await page.request.get("/api/sync/code-projects/pull?limit=500");
  expect(response.ok()).toBe(true);
  return response.json();
}
