import { createHash, randomUUID } from "node:crypto";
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

/** A day of « Tes avancées », on a project's page. */
export const dayRow = (page: Page, day: string): Locator =>
  page.locator(`[data-testid=project-day-row][data-day="${day}"]`);

/** Types the note open on the page, in its day, then « OK » (028). */
export async function writeDayNote(page: Page, day: string, note: string): Promise<void> {
  const input = dayRow(page, day).getByTestId("edit-input");
  await expect(input).toBeFocused();
  await input.fill(note);
  await dayRow(page, day).getByTestId("edit-ok").click();
  await expect(input).toHaveCount(0);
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
export async function pullCodeProjects(page: Page): Promise<{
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

const CODE_PROJECTS_NAMESPACE = "8b1f3c2a-5d4e-4f60-9a7b-0c0de0200020";

/** UUIDv5 (RFC 9562) in Node, the same derivation as `codeProgressId` (020 data-model). */
export function codeProgressIdFor(projectId: string, progressOn: string): string {
  const namespace = Buffer.from(CODE_PROJECTS_NAMESPACE.replaceAll("-", ""), "hex");
  const hash = createHash("sha1")
    .update(namespace)
    .update(`code_progress:${projectId}:${progressOn}`, "utf8")
    .digest();
  const bytes = hash.subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

/** The device's calendar day, `delta` days from today (`YYYY-MM-DD`). */
export function localDay(delta = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + delta);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Rows per push (code-projects-sync-api contract). */
const PUSH_MAX = 500;

export type SeedProject = {
  name: string;
  url?: string;
  /** Days back from today the project was created (default 60). */
  createdDaysAgo?: number;
  archived?: boolean;
  /** Progress days, as `YYYY-MM-DD`. */
  days?: readonly string[];
  notes?: Readonly<Record<string, string>>;
};

/**
 * Seeds projects and progress through `/api/sync/code-projects/push` (tasks.md E2E rules); a
 * reload then pulls them onto the device. Returns the ids by name.
 */
export async function seedCodeProjects(
  page: Page,
  projects: readonly SeedProject[],
): Promise<Record<string, string>> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000020`;
  const ids: Record<string, string> = {};
  const projectRows = projects.map((project) => {
    const id = randomUUID();
    ids[project.name] = id;
    const created = new Date(Date.now() - (project.createdDaysAgo ?? 60) * 86_400_000);
    return {
      id,
      name: project.name,
      url: project.url ?? null,
      links: [],
      archived_at: project.archived ? new Date().toISOString() : null,
      created_at: created.toISOString(),
      deleted_at: null,
      fields_updated_at: {
        name: stamp,
        url: stamp,
        links: stamp,
        archived_at: stamp,
        deleted_at: stamp,
      },
    };
  });
  const progressRows = projects.flatMap((project) =>
    (project.days ?? []).map((day) => ({
      id: codeProgressIdFor(ids[project.name]!, day),
      project_id: ids[project.name]!,
      progress_on: day,
      note: project.notes?.[day] ?? null,
      created_at: `${day}T12:00:00.000Z`,
      deleted_at: null,
      fields_updated_at: { project_id: stamp, progress_on: stamp, note: stamp, deleted_at: stamp },
    })),
  );
  // A push takes 500 rows at most (contract): the projects first, then their progress in batches.
  let sent = 0;
  let first = true;
  while (first || sent < progressRows.length) {
    const batchProjects = first ? projectRows : [];
    const progress = progressRows.slice(sent, sent + PUSH_MAX - batchProjects.length);
    sent += progress.length;
    first = false;
    const response = await page.request.post("/api/sync/code-projects/push", {
      headers: { origin: new URL(page.url()).origin },
      data: { projects: batchProjects, progress },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  return ids;
}

/** Days of progress on the device (IndexedDB `codeProgress`), deleted ones included. */
export async function localProgressCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const count = await new Promise<number>((resolve, reject) => {
      const request = db.transaction("codeProgress").objectStore("codeProgress").count();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return count;
  });
}
