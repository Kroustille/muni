import { expect, type Locator, type Page } from "@playwright/test";

/** 024 Idées de projet e2e helpers: the project page's « Idées » section and the server rows. */

export const SYNC_WITHIN_MS = 20_000;

export const ideaSection = (page: Page): Locator => page.getByTestId("project-ideas");

/** The open ideas, in their shared order. */
export const openIdeaRows = (page: Page): Locator => page.getByTestId("project-idea-row");

export const openIdeaRow = (page: Page, title: string): Locator =>
  openIdeaRows(page).filter({
    has: page.getByTestId("project-idea-title").getByText(title, { exact: true }),
  });

/** Titles of the open ideas, top first. */
export async function openIdeaTitles(page: Page): Promise<string[]> {
  return page
    .getByTestId("project-idea-title")
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ""));
}

/** « Ajouter une idée »: type, then Return (no tap). */
export async function addIdeaOnPage(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("project-idea-input");
  await field.fill(text);
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(openIdeaRow(page, text)).toBeVisible();
}

/** Opens an open idea's menu, then picks `action` (`moveToTop`, `moveUp`, `changeProject`…). */
export async function ideaMenuAction(
  page: Page,
  title: string,
  action: string,
  row: Locator = openIdeaRow(page, title),
): Promise<void> {
  await row.getByTestId("project-idea-menu").click();
  const sheet = page.getByTestId("project-idea-menu-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(`project-idea-action-${action}`).click();
  await expect(sheet).toHaveCount(0);
}

/** « Quel projet ? »: picks `name`. */
export async function pickProject(page: Page, name: string): Promise<void> {
  const sheet = page.getByTestId("project-picker-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name, exact: true }).click();
  await expect(sheet).toHaveCount(0);
}

export type ServerIdea = {
  id: string;
  title: string;
  status: string | null;
  project_id?: string | null;
  project_rank?: string | null;
  realized_on?: string | null;
  deleted_at: string | null;
};

/** Live ideas of the account on the server (`/api/sync/pull`). */
export async function pullIdeas(page: Page): Promise<ServerIdea[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.ok()).toBe(true);
  const { items } = (await response.json()) as { items: (ServerIdea & { type: string })[] };
  return items.filter((item) => item.type === "idea" && item.deleted_at === null);
}

/** The project's id, read from its page's URL (`/projects/{id}`). */
export function projectIdFromUrl(page: Page): string {
  const match = /\/projects\/([^/?#]+)/.exec(page.url());
  if (match === null) throw new Error(`Not a project page: ${page.url()}`);
  return match[1]!;
}
