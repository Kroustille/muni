import { expect, test, type Page } from "@playwright/test";

import { souvenirToWire, type Souvenir } from "../../src/domain/souvenir";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  comeBack,
  killAndReopen,
  leaveField,
  openField,
  seedFullSouvenir,
  sendToBackground,
  storedRow,
} from "./direct-edit-helpers";

/**
 * 028 US4 (T2834), SC-004: no way out of a text being typed loses a word. Each test types 300
 * characters after a souvenir's story, key by key, then leaves in one way. What the owner reads on
 * the page and what the device stores are both checked, and « Annuler » gives the exact text back.
 */
test.use(PHONE);

const COPY_PREFIX = "muni.unfinished:";
/** 300 characters, without a space at the end: spaces around a text aren't kept. */
const WORDS = `${" Et puis on a marché jusqu'au phare, sans se presser.".repeat(6).slice(0, 299)}!`;
const OTHER = "Écrit sur l'ordinateur pendant ce temps.";

const field = (page: Page, name = "body") => page.locator(`[data-field="${name}"]`);
const input = (page: Page) => field(page).getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action").tap();
const offer = (page: Page) => page.getByTestId("edit-found");

const stored = async (page: Page, id: string): Promise<string | null | undefined> =>
  (await storedRow<Souvenir>(page, "souvenirs", id))?.body;

/** The device holds exactly this text. */
async function expectStored(page: Page, id: string, text: string | null): Promise<void> {
  await expect.poll(() => stored(page, id)).toBe(text);
}

/** The words left on the device by this browser's tabs. */
const copies = (page: Page): Promise<string[]> =>
  page.evaluate(
    (prefix) =>
      Object.entries({ ...localStorage })
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => (JSON.parse(value as string) as { text: string }).text),
    COPY_PREFIX,
  );

async function openSouvenir(page: Page, id: string): Promise<void> {
  await page.goto(`/souvenirs/${id}`);
  await expect(field(page, "title")).toBeVisible();
}

/** Opens the story with a tap and types 300 characters at its end, without leaving it. */
async function typeWords(page: Page, before: string, words = WORDS): Promise<string> {
  await expect(field(page)).toContainText(before.slice(0, 40));
  await openField(page, "body");
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(words);
  await expect(input(page)).toHaveValue(before + words);
  return before + words;
}

/** Another device writes this souvenir; this one receives it with its next sync. */
async function writeElsewhere(
  page: Page,
  souvenir: Souvenir,
  change: Partial<Souvenir>,
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const names: Record<string, string> = { deletedAt: "deleted_at" };
  const wire = souvenirToWire({ ...souvenir, ...change });
  const response = await page.request.post("/api/sync/memories-growth/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      souvenirs: [
        {
          ...wire,
          fields_updated_at: Object.fromEntries(
            Object.keys(change).map((key) => [names[key] ?? key, stamp]),
          ),
        },
      ],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

async function start(page: Page, more: Partial<Souvenir> = {}) {
  await signInReady(page);
  const seeded = await seedFullSouvenir(page, more);
  return { ...seeded, id: seeded.souvenir.id, before: seeded.souvenir.body ?? "" };
}

test("300 characters are 300 characters", () => {
  expect(WORDS).toHaveLength(300);
  expect(WORDS).toBe(WORDS.trimEnd());
});

// ---------------------------------------------------------------------------------------------
// Leaving the page or the field
// ---------------------------------------------------------------------------------------------

const EXITS: {
  name: string;
  open: (page: Page, id: string) => Promise<void>;
  leave: (page: Page, personId: string) => Promise<void>;
}[] = [
  {
    name: "back",
    open: async (page, id) => {
      await page.goto("/souvenirs/liste");
      await page.locator(`a[href="/souvenirs/${id}"]`).first().tap();
      await expect(field(page, "title")).toBeVisible();
    },
    leave: async (page) => {
      await page.goBack();
      await expect(page).toHaveURL(/\/souvenirs\/liste$/u);
    },
  },
  {
    name: "a tapped link",
    open: openSouvenir,
    leave: async (page, personId) => {
      await page.locator(`main a[href="/people/${personId}"]`).first().tap();
      await expect(page).toHaveURL(new RegExp(`/people/${personId}$`, "u"));
    },
  },
  {
    name: "Échap",
    open: openSouvenir,
    leave: async (page) => {
      await leaveField(page, "escape");
      await expect(input(page)).toHaveCount(0);
    },
  },
  {
    name: "a reload",
    open: openSouvenir,
    leave: async (page) => {
      await page.reload();
      await expect(field(page, "title")).toBeVisible();
    },
  },
];

for (const { name, open, leave } of EXITS) {
  test(`${name}: the words are saved, and « Annuler » is there`, async ({ page }) => {
    const { id, before, person } = await start(page);

    // Undone on the page reached.
    await open(page, id);
    const typed = await typeWords(page, before);
    await leave(page, person.id);
    await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();
    await expectStored(page, id, typed);
    await undo(page);
    await expectStored(page, id, before);
    await expect(toast(page)).toHaveCount(0);

    // Kept: the page reopened reads them, and nothing is left aside.
    await open(page, id);
    await typeWords(page, before);
    await leave(page, person.id);
    await expectStored(page, id, typed);
    await openSouvenir(page, id);
    await expect(field(page)).toContainText(typed);
    await expect(offer(page)).toHaveCount(0);
    expect(await copies(page)).toEqual([]);
  });
}

test("offline, a link that loads the next page whole keeps the words and « Annuler »", async ({
  page,
  context,
}) => {
  const { id, before, person } = await start(page);
  // Both pages opened once as documents: the service worker has them.
  await page.goto(`/people/${person.id}`);
  await expect(page.getByTestId("person-name-title")).toHaveText(person.name);
  await openSouvenir(page, id);
  await context.setOffline(true);

  const typed = await typeWords(page, before);
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  await page.locator(`main a[href="/people/${person.id}"]`).first().tap();
  await expect(page.getByTestId("person-name-title")).toHaveText(person.name);
  expect(await page.evaluate(() => "__samePage" in window), "a full navigation").toBe(false);
  await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();
  await expectStored(page, id, typed);
  await undo(page);
  await expectStored(page, id, before);

  // Typing until the very end of the page: nothing left the field first.
  await openSouvenir(page, id);
  await typeWords(page, before);
  await page.goto(`/people/${person.id}`);
  await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();
  await expectStored(page, id, typed);
  await openSouvenir(page, id);
  await expect(field(page)).toContainText(typed);
  await context.setOffline(false);
});

// ---------------------------------------------------------------------------------------------
// The app left, or killed
// ---------------------------------------------------------------------------------------------

test("in the background the words are saved and the field stays open", async ({ page }) => {
  const { id, before } = await start(page);
  await openSouvenir(page, id);
  const typed = await typeWords(page, before);

  await sendToBackground(page);
  await expectStored(page, id, typed);
  await comeBack(page);
  await expect(input(page)).toHaveValue(typed);
  await expect(toast(page)).toHaveCount(0);

  // The typing goes on; « Annuler » returns to the text from before all of it (FR-023).
  await page.keyboard.type(" Fin.");
  await leaveField(page, "ok");
  await expectStored(page, id, `${typed} Fin.`);
  await undo(page);
  await expectStored(page, id, before);
});

test("killed in the background, then reopened: the words are in the story", async ({ page }) => {
  const { id, before } = await start(page);
  await openSouvenir(page, id);
  const typed = await typeWords(page, before);
  await sendToBackground(page);
  const next = await killAndReopen(page);
  await expect(field(next)).toContainText(typed);
  await expectStored(next, id, typed);
  await expect(offer(next)).toHaveCount(0);
});

test("killed while typing: the words are saved at the next opening, and can be undone", async ({
  page,
}) => {
  const { id, before } = await start(page);
  await openSouvenir(page, id);
  const typed = await typeWords(page, before);
  // The copy is at most one second old (FR-024).
  await expect.poll(() => copies(page), { timeout: 1_000 }).toEqual([typed]);

  const next = await killAndReopen(page);
  await expect(field(next)).toContainText(typed);
  await expect(toast(next)).toContainText(t("edit.found.saved"));
  await expectStored(next, id, typed);
  await undo(next);
  await expectStored(next, id, before);
  expect(await copies(next)).toEqual([]);
});

test("killed after the story changed: the newer one stays, the words are offered", async ({
  page,
}) => {
  const { souvenir, id, before } = await start(page);
  await openSouvenir(page, id);
  const typed = await typeWords(page, before);
  await writeElsewhere(page, souvenir, { body: OTHER });
  await expectStored(page, id, OTHER);
  await expect.poll(() => copies(page)).toEqual([typed]);

  const next = await killAndReopen(page);
  await expect(offer(next)).toContainText(t("edit.found"));
  await expect(field(next)).toContainText(OTHER);
  expect(await stored(next, id)).toBe(OTHER);

  // Offered as long as nothing was decided.
  await next.reload();
  await offer(next).getByTestId("edit-found-resume").tap();
  await expect(input(next)).toBeFocused();
  await expect(input(next)).toHaveValue(typed);
  expect(await stored(next, id)).toBe(OTHER);
  await leaveField(next, "ok");
  await expectStored(next, id, typed);
  await undo(next);
  await expectStored(next, id, OTHER);
});

// ---------------------------------------------------------------------------------------------
// Another device
// ---------------------------------------------------------------------------------------------

test("a sync that changes the story leaves the typed words alone, and « Annuler » brings it", async ({
  page,
}) => {
  const { souvenir, id, before } = await start(page);
  await openSouvenir(page, id);

  // Open and not touched yet: the field follows (FR-026).
  await openField(page, "body");
  const first = `${before} Lu sur l'ordinateur.`;
  await writeElsewhere(page, souvenir, { body: first });
  await expect(input(page)).toHaveValue(first);

  const typed = await typeWords(page, first);
  await writeElsewhere(page, souvenir, { body: OTHER });
  await expectStored(page, id, OTHER);
  await expect(input(page)).toHaveValue(typed);
  await expect(input(page)).toBeFocused();

  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.elsewhere"));
  await expectStored(page, id, typed);
  await expect(field(page)).toContainText(typed);
  await undo(page);
  await expectStored(page, id, OTHER);
  await expect(field(page)).toContainText(OTHER);
});

test("deleted on another device while typing: « Restaurer » keeps the words", async ({ page }) => {
  const { souvenir, id, before } = await start(page);
  await openSouvenir(page, id);
  const typed = await typeWords(page, before);
  await writeElsewhere(page, souvenir, { deletedAt: new Date().toISOString() });
  const deleted = async () =>
    (await storedRow<Souvenir>(page, "souvenirs", id))?.deletedAt !== null;
  await expect.poll(deleted).toBe(true);
  await expect(input(page)).toHaveValue(typed);

  await leaveField(page, "ok");
  await expect(page.getByTestId("edit-gone")).toBeVisible();
  await page.getByTestId("edit-gone-restore").tap();
  await expect.poll(deleted).toBe(false);
  await expectStored(page, id, typed);
  await openSouvenir(page, id);
  await expect(field(page)).toContainText(typed);
});

test("deleted on another device, then left by going back: the page restores both", async ({
  page,
}) => {
  const { souvenir, id, before } = await start(page);
  await EXITS[0]!.open(page, id);
  const typed = await typeWords(page, before);
  await writeElsewhere(page, souvenir, { deletedAt: new Date().toISOString() });
  await expect
    .poll(async () => (await storedRow<Souvenir>(page, "souvenirs", id))?.deletedAt ?? null)
    .not.toBeNull();
  await page.goBack();
  await expect(page).toHaveURL(/\/souvenirs\/liste$/u);
  await expect.poll(() => copies(page)).toEqual([typed]);

  await page.goto(`/souvenirs/${id}`);
  await page.getByTestId("edit-gone-restore").tap();
  await expect(field(page)).toContainText(before.slice(0, 40));
  // In the story, or offered under it.
  if ((await stored(page, id)) !== typed) {
    await offer(page).getByTestId("edit-found-resume").tap();
    await expect(input(page)).toHaveValue(typed);
    await leaveField(page, "ok");
  }
  await expectStored(page, id, typed);
});

// ---------------------------------------------------------------------------------------------
// Too long, another tab, sign-out
// ---------------------------------------------------------------------------------------------

test("a story too long, left by going back, is offered whole", async ({ page }) => {
  const long = "Une journée de mer. ".repeat(495).trim();
  const { id } = await start(page, { body: long });
  await EXITS[0]!.open(page, id);
  const typed = await typeWords(page, long);
  expect(typed.length).toBeGreaterThan(10_000);
  await page.goBack();
  await expect(page).toHaveURL(/\/souvenirs\/liste$/u);
  await expect(toast(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(long);

  // Offered on the page, after a load too.
  await page.locator(`a[href="/souvenirs/${id}"]`).first().tap();
  await expect(offer(page)).toBeVisible();
  await page.reload();
  await offer(page).getByTestId("edit-found-resume").tap();
  await expect(input(page)).toHaveValue(typed);
  // Left as it is, it stays open, uncut, with its message.
  await leaveField(page, "ok");
  await expect(field(page).getByTestId("edit-message")).toHaveText(t("memories.error.bodyTooLong"));
  await expect(input(page)).toHaveValue(typed);

  const shorter = typed.slice(0, 10_000).trimEnd();
  await input(page).fill(shorter);
  await leaveField(page, "ok");
  await expectStored(page, id, shorter);
  expect(await copies(page)).toEqual([]);

  // Not wanted: « Oublier » takes the words away for good.
  await openField(page, "body");
  await input(page).fill(typed);
  await page.reload();
  await offer(page).getByTestId("edit-found-forget").tap();
  await expect(offer(page)).toHaveCount(0);
  expect(await copies(page)).toEqual([]);
  await page.reload();
  await expect(field(page, "title")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(shorter);
});

test("a second tab leaves the first one's words alone, and each tab keeps its own", async ({
  page,
  context,
}) => {
  const { id, before } = await start(page);
  await openSouvenir(page, id);
  const first = await typeWords(page, before);
  await expect.poll(() => copies(page)).toEqual([first]);

  // Opened while the first one types: its words are neither saved nor offered here.
  const second = await context.newPage();
  await openSouvenir(second, id);
  await expect(field(second)).toContainText(before);
  await expect(offer(second)).toHaveCount(0);
  expect(await stored(second, id)).toBe(before);

  const other = await typeWords(second, before, ` Vu d'ici.${WORDS}`);
  await expect.poll(async () => (await copies(page)).sort()).toEqual([first, other].sort());
  await leaveField(page, "ok");
  await expectStored(page, id, first);
  await expect(input(second)).toHaveValue(other);

  // The last one left wins; it says so, and « Annuler » brings the first one's words back.
  await leaveField(second, "ok");
  await expect(toast(second)).toContainText(t("edit.elsewhere"));
  await expectStored(second, id, other);
  await undo(second);
  await expectStored(second, id, first);
  expect(await copies(page)).toEqual([]);
});

test("a sign-out leaves no word on the device, those of another tab included", async ({
  page,
  context,
}) => {
  test.slow();
  const { id, before } = await start(page);
  // A title too long, left by going away: its copy stays on the device.
  await openSouvenir(page, id);
  await openField(page, "title");
  await field(page, "title").getByTestId("edit-input").fill("Très long ".repeat(30));
  await page.goto("/settings");
  await expect.poll(async () => (await copies(page)).length).toBe(1);

  const second = await context.newPage();
  await openSouvenir(second, id);
  await typeWords(second, before);
  await expect.poll(async () => (await copies(page)).length).toBe(2);

  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/u);
  await expect(second).toHaveURL(/\/sign-in/u);
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
  expect(await copies(page)).toEqual([]);
  // Nothing of the souvenir either, under any key, in either tab.
  for (const tab of [page, second]) {
    const kept = await tab.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(kept).not.toContain(id);
    expect(kept).not.toContain("jusqu'au phare");
  }
});
