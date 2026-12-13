import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";

export const t = (key: keyof typeof fr): string => fr[key];

/** `{name}` placeholders of a French string filled. */
export function fill(key: keyof typeof fr, params: Record<string, string | number>): string {
  return Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    t(key),
  );
}

export const COMPOSITIONS = "/music-practice/compositions";

/** Today's Europe/Paris day (the app's day for compositions). */
export function parisDay(offsetDays = 0, now = new Date()): string {
  const shifted = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(shifted);
}

/** The undo toast (role status with « Annuler »). */
export const undoToast = (page: Page): Locator =>
  page.getByRole("status").filter({ hasText: t("action.cancel") });

export async function signInToCompositions(page: Page): Promise<string> {
  const email = await signIn(page);
  await page.goto(COMPOSITIONS);
  await expect(page.getByTestId("composition-list")).toBeVisible();
  await expect(page.getByTestId("composition-quick-add-title")).toBeEditable();
  return email;
}

/** Quick add from the list; returns the new row. */
export async function quickAddComposition(page: Page, title: string): Promise<Locator> {
  await page.getByTestId("composition-quick-add-title").fill(title);
  await page.getByTestId("composition-quick-add-submit").click();
  const row = page.locator('[data-testid^="composition-row-"]').filter({ hasText: title });
  await expect(row).toBeVisible();
  return row;
}

export async function openComposition(page: Page, title: string): Promise<void> {
  await page
    .locator('[data-testid^="composition-row-"]')
    .filter({ hasText: title })
    .getByRole("link")
    .first()
    .click();
  await expect(page.getByTestId("composition-title")).toHaveText(title);
}

export const stageButton = (page: Page, stage: string): Locator =>
  page.getByTestId(`composition-stage-${stage}`);

export const stageHeading = (page: Page): Locator => page.getByTestId("composition-stage-heading");

/** Waits until this device's IndexedDB holds the composition with `status` (a write landed). */
export async function waitForLocalStatus(page: Page, id: string, status: string): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(async (compositionId) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("muni");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => resolve(request.result);
        });
        const row = await new Promise<{ status?: string } | undefined>((resolve, reject) => {
          const get = db
            .transaction("musicPracticeCompositions")
            .objectStore("musicPracticeCompositions")
            .get(compositionId);
          get.onsuccess = () => resolve(get.result as { status?: string } | undefined);
          get.onerror = () => reject(get.error);
        });
        db.close();
        return row?.status;
      }, id),
    )
    .toBe(status);
}

export async function menuAction(page: Page, action: string): Promise<void> {
  await page.getByTestId("composition-menu").click();
  await page.getByTestId(`composition-menu-${action}`).click();
}

/** A composition as a pre-022 tab pushes it: the 012 keys only. */
export function legacyCompositionWire(input: {
  title: string;
  status: "idea" | "in_progress" | "paused" | "finished" | "archived";
  id?: string;
  sessionNotes?: { date: string; text: string }[];
}): Record<string, unknown> {
  const stamp = `${Date.now() - 3 * 86_400_000}-0-legacy-device`;
  return {
    id: input.id ?? randomUUID(),
    title: input.title,
    status: input.status,
    started_at: null,
    finished_at: input.status === "finished" ? parisDay(-3) : null,
    last_worked_at: null,
    genre_style: null,
    tempo_bpm: null,
    mood: null,
    notes: null,
    external_url: null,
    session_notes: input.sessionNotes ?? [],
    linked_track_ids: null,
    deleted_at: null,
    fields_updated_at: {
      title: stamp,
      status: stamp,
      ...(input.sessionNotes ? { session_notes: stamp } : {}),
      ...(input.status === "finished" ? { finished_at: stamp } : {}),
    },
    server_updated_at: null,
  };
}

/** Pushes rows straight to the server, as another device would. */
export async function pushMusicPractice(
  page: Page,
  body: Record<string, unknown[]>,
): Promise<void> {
  const response = await page.request.post("/api/sync/music-practice/push", {
    headers: { origin: new URL(page.url()).origin },
    data: body,
  });
  expect(response.ok(), await response.text()).toBe(true);
}

/** Reloads until `locator` shows (a sync pulls what another device wrote). */
export async function reloadUntilVisible(page: Page, locator: Locator, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await locator.isVisible().catch(() => false)) return;
    await page.reload();
    await page.waitForTimeout(800);
  }
  await expect(locator).toBeVisible();
}

/** A second device of the same person (same session cookie). */
export async function openSecondDevice(browser: Browser, signedIn: Page) {
  const storageState = await signedIn.context().storageState();
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  return { context, page };
}

const parisClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The instant `day` at `time` (« HH:MM ») on the Europe/Paris clock. */
export function parisInstant(day: string, time: string): Date {
  for (const offset of ["+01:00", "+02:00"]) {
    const candidate = new Date(`${day}T${time}:00${offset}`);
    if (parisClock.format(candidate) === time) return candidate;
  }
  throw new Error(`no Paris instant for ${day} ${time}`);
}

/** Signs in, then runs the page on a fake clock from `time` (it flows from there). */
export async function signInWithClock(page: Page, time: Date): Promise<void> {
  await signIn(page);
  await page.clock.install({ time });
  await page.goto(COMPOSITIONS);
  await expect(page.getByTestId("composition-list")).toBeVisible();
  await expect(page.getByTestId("composition-quick-add-title")).toBeEditable();
}

/** History rows of the open composition. */
export const sessionRows = (page: Page): Locator =>
  page.getByTestId("composition-sessions").locator('[data-testid^="composition-session-"]');

/** A composition as a release-2 device pushes it, every field stamped at `stampMs`. */
export function compositionWire(input: {
  title: string;
  stampMs: number;
  id?: string;
  status?: "in_progress" | "paused" | "finished" | "archived";
  stage?: string | null;
  nextObjective?: string | null;
  lastWorkedAt?: string | null;
  focusPinnedAt?: string | null;
}): Record<string, unknown> {
  const stamp = `${input.stampMs}-0-e2e-seed`;
  const fields = [
    "title",
    "status",
    "started_at",
    "finished_at",
    "last_worked_at",
    "stage",
    "released_on",
    "checklist",
    "next_objective",
    "focus_pinned_at",
    "stall_reminded_on",
    "stall_snoozed_until",
  ];
  return {
    id: input.id ?? randomUUID(),
    title: input.title,
    status: input.status ?? "in_progress",
    started_at: null,
    finished_at: null,
    last_worked_at: input.lastWorkedAt ?? null,
    genre_style: null,
    tempo_bpm: null,
    mood: null,
    notes: null,
    external_url: null,
    session_notes: [],
    linked_track_ids: null,
    deleted_at: null,
    stage: input.stage === undefined ? "idea" : input.stage,
    released_on: null,
    checklist: { done: [], own: [] },
    next_objective: input.nextObjective ?? null,
    focus_pinned_at: input.focusPinnedAt ?? null,
    stall_reminded_on: null,
    stall_snoozed_until: null,
    fields_updated_at: Object.fromEntries(fields.map((field) => [field, stamp])),
    server_updated_at: null,
  };
}

/** An ended manual session on `date`. */
export function sessionWire(input: {
  compositionId: string;
  date: string;
  stampMs: number;
  durationMinutes?: number;
  stage?: string | null;
}): Record<string, unknown> {
  const stamp = `${input.stampMs}-0-e2e-seed`;
  const fields = [
    "composition_id",
    "date",
    "started_at",
    "ended_at",
    "duration_minutes",
    "objective",
    "objective_reached",
    "stage",
    "approach",
    "note",
  ];
  return {
    id: randomUUID(),
    composition_id: input.compositionId,
    date: input.date,
    started_at: null,
    ended_at: null,
    duration_minutes: input.durationMinutes ?? 60,
    objective: null,
    objective_reached: null,
    stage: input.stage ?? null,
    approach: null,
    note: null,
    deleted_at: null,
    fields_updated_at: Object.fromEntries(fields.map((field) => [field, stamp])),
    server_updated_at: null,
  };
}
