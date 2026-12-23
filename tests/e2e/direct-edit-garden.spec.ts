import { expect, test, type Page } from "@playwright/test";

import { GARDEN_NOTES_MAX, plantToWire, type Plant } from "../../src/domain/plant";
import {
  CULTURE_LOCATION_MAX,
  CULTURE_TITLE_MAX,
  CULTURE_VARIETY_MAX,
  vegetableCultureToWire,
  type VegetableCulture,
} from "../../src/domain/vegetable-culture";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldBox,
  leaveField,
  openField,
  outboxIds,
  seedBareCulture,
  seedBarePlant,
  seedFullCulture,
  seedFullPlant,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";

/**
 * 028 stage 6 (T2894): a plant and a culture of the potager are changed where they are read. The
 * watering, the care, the « soins saisonniers » and the milestones stay as they are.
 */

const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const message = (page: Page) => page.getByTestId("edit-message");
const place = (page: Page, tag: Plant["locationTag"]) => page.getByTestId(`plant-location-${tag}`);

type Kind = "plant" | "culture";
const STORE = { plant: "plants", culture: "vegetableCultures" } as const;
const OUTBOX = { plant: "plantsOutbox", culture: "vegetableCultureOutbox" } as const;
const PATH = { plant: "/plants", culture: "/plants/potager" } as const;

const plantOf = async (page: Page, id: string) => (await storedRow<Plant>(page, STORE.plant, id))!;
const cultureOf = async (page: Page, id: string) =>
  (await storedRow<VegetableCulture>(page, STORE.culture, id))!;

async function openPage(
  page: Page,
  kind: Kind,
  { id, title }: { id: string; title: string },
): Promise<void> {
  await page.goto(`${PATH[kind]}/${id}`);
  await expect(heading(page)).toHaveText(title);
}

/** Given the focus back, « Modifier … » is there for VoiceOver: neither seen nor touched. */
const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device writes it; this one receives it with its next sync. */
async function writeElsewhere(
  page: Page,
  row: { plant: Plant } | { culture: VegetableCulture },
  field: string,
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const fields_updated_at = { [field]: stamp };
  const response = await page.request.post("/api/sync/plants-garden/push", {
    headers: { origin: new URL(page.url()).origin },
    data:
      "plant" in row
        ? { plants: [{ ...plantToWire(row.plant), fields_updated_at }] }
        : { cultures: [{ ...vegetableCultureToWire(row.culture), fields_updated_at }] },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const [store, id] =
    "plant" in row ? [STORE.plant, row.plant.id] : [STORE.culture, row.culture.id];
  // A sync already running takes this request for itself: ask again until the row is here.
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      const here = await storedRow<Plant | VegetableCulture>(page, store, id);
      return Object.values(here?.fieldsUpdatedAt ?? {}).includes(stamp);
    })
    .toBe(true);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline, a plant: each field changed and undone; deleted, it comes back from the list", async ({
    page,
  }) => {
    await signInReady(page);
    const plant = await seedFullPlant(page);
    const { id, notes } = plant;
    // Reached from its list, which « Supprimer » goes back to.
    await page.goto("/plants");
    await page.getByTestId(`plant-row-${id}`).tap();
    await expect(heading(page)).toHaveText("Ficus");
    await page.context().setOffline(true);

    await typeInField(page, "title", "  Ficus lyrata ");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    await expect(heading(page)).toHaveText("Ficus lyrata");
    const renamed = await plantOf(page, id);
    expect(renamed).toMatchObject({ title: "Ficus lyrata", notes, locationTag: "indoor" });
    expect(Object.keys(renamed.fieldsUpdatedAt)).toEqual(["title"]);
    await undoing(page, t("edit.saved.name"));
    await expect(heading(page)).toHaveText("Ficus");

    await place(page, "both").tap();
    await expect(place(page, "both")).toHaveAttribute("aria-pressed", "true");
    await expect(toast(page)).toContainText(t("plants.edit.saved.location"));
    expect((await plantOf(page, id)).locationTag).toBe("both");
    await undoing(page, t("plants.edit.saved.location"));
    await expect(place(page, "indoor")).toHaveAttribute("aria-pressed", "true");

    await typeInField(page, "notes", " \n ");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("plants.edit.removed.notes"));
    await expect(page.locator(add("notes"))).toBeVisible();
    expect((await plantOf(page, id)).notes).toBeNull();
    await undoing(page, t("plants.edit.removed.notes"));
    await expect(fieldBox(page, "notes")).toContainText("Pas trop d'eau l'hiver.");

    await typeInField(page, "title", "   ");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveText(t("edit.nameBack"));
    await expect(heading(page)).toHaveText("Ficus");

    // The rest of the page works as before, and leaves what was edited alone.
    await page.getByTestId("plant-water-button").tap();
    await expect(page.getByTestId("plant-last-watered")).toContainText(
      t("plants.lastWatered.today"),
    );
    await page.getByTestId("plant-seasonal-season").selectOption("spring");
    await page.getByTestId("plant-seasonal-action").fill("Rempoter");
    await page.getByTestId("plant-seasonal-add").tap();
    await expect(page.locator('[data-testid^="plant-seasonal-hint-"]')).toContainText("Rempoter");
    expect(await plantOf(page, id)).toMatchObject({ title: "Ficus", notes });

    await page.getByTestId("plant-delete").tap();
    await expect(page).toHaveURL(/\/plants$/u);
    await expect(toast(page)).toContainText(t("plants.edit.deleted"));
    await expect(page.getByTestId(`plant-row-${id}`)).toHaveCount(0);
    await undoing(page, t("plants.edit.deleted"));
    await page.getByTestId(`plant-row-${id}`).tap();
    await expect(heading(page)).toHaveText("Ficus");
    expect(await plantOf(page, id)).toMatchObject({ deletedAt: null, notes });
    await page.context().setOffline(false);
  });

  test("a bare culture: a « + » for each empty field, one stamp for each, nothing cut; and it follows the other devices", async ({
    page,
  }) => {
    await signInReady(page);
    const culture = await seedBareCulture(page);
    const { id } = culture;
    await openPage(page, "culture", culture);
    await expect(page.getByTestId("edit-add")).toHaveText([
      t("plants.edit.label.variety"),
      t("plants.edit.label.locationNote"),
      t("plants.edit.label.notes"),
    ]);

    // Opened then left: nothing to write.
    await openField(page, "variety");
    await leaveField(page, "escape");
    await expect(page.locator(add("variety"))).toBeVisible();
    expect(await outboxIds(page, OUTBOX.culture)).toEqual([]);

    const tooLong = [
      [
        "title",
        CULTURE_TITLE_MAX,
        t("plants.edit.tooLong.name"),
        "Tomates cerises",
        t("edit.saved.name"),
      ],
      [
        "variety",
        CULTURE_VARIETY_MAX,
        t("plants.edit.tooLong.variety"),
        "Noire de Crimée",
        t("plants.edit.added.variety"),
      ],
      [
        "locationNote",
        CULTURE_LOCATION_MAX,
        t("plants.edit.tooLong.locationNote"),
        "Bac 3",
        t("plants.edit.added.locationNote"),
      ],
      [
        "notes",
        GARDEN_NOTES_MAX,
        t("plants.edit.tooLong.notes"),
        "Tuteurer.",
        t("plants.edit.added.notes"),
      ],
    ] as const;
    for (const [field, max, refused, words, saved] of tooLong) {
      await test.step(field, async () => {
        const long = "a".repeat(max + 1);
        await typeInField(page, field, long);
        await leaveField(page, "escape");
        await expect(message(page)).toHaveText(refused);
        await expect(input(page)).toHaveValue(long);
        await input(page).fill(words);
        const { fieldsUpdatedAt: before } = await cultureOf(page, id);
        await leaveField(page, "escape");
        await expect(toast(page)).toContainText(saved);
        await expect(fieldBox(page, field)).toContainText(words);
        const { fieldsUpdatedAt: after, ...stored } = await cultureOf(page, id);
        expect(stored[field]).toBe(words);
        const stamped = Object.keys(after).filter((name) => after[name] !== before[name]);
        expect(stamped, "its stamp alone").toEqual([field]);
      });
    }
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
    await undoing(page, t("plants.edit.added.notes"));
    await expect(page.locator(add("notes"))).toBeVisible();

    await typeInField(page, "title", " ");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveText(t("edit.nameBack"));
    await expect(heading(page)).toHaveText("Tomates cerises");

    // Changed there: the page follows, except the words being typed.
    await expect.poll(() => outboxIds(page, OUTBOX.culture)).toEqual([]);
    await typeInField(page, "variety", "Rose de Berne");
    const elsewhere = { ...culture, variety: "Green Zebra", locationNote: "Serre" };
    await writeElsewhere(page, { culture: elsewhere }, "location_note");
    await expect(fieldBox(page, "locationNote")).toContainText("Serre");
    await writeElsewhere(page, { culture: elsewhere }, "variety");
    await expect(input(page)).toHaveValue("Rose de Berne");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.elsewhere"));
    await undoing(page, t("plants.edit.saved.variety"));
    await expect(fieldBox(page, "variety")).toContainText("Green Zebra");

    // Deleted there while words are typed: they stay, and « Restaurer » saves them.
    await expect.poll(() => outboxIds(page, OUTBOX.culture)).toEqual([]);
    await typeInField(page, "notes", "Pincer les gourmands.");
    const deletedAt = new Date().toISOString();
    await writeElsewhere(page, { culture: { ...elsewhere, deletedAt } }, "deleted_at");
    await expect(input(page)).toHaveValue("Pincer les gourmands.");
    await leaveField(page, "ok");
    await page.getByTestId("edit-gone-restore").tap();
    await expect(fieldBox(page, "notes")).toContainText("Pincer les gourmands.");
    await expect
      .poll(() => cultureOf(page, id))
      .toMatchObject({ deletedAt: null, notes: "Pincer les gourmands." });

    // Deleted there while it is read: the page says so, and brings it back.
    await expect.poll(() => outboxIds(page, OUTBOX.culture)).toEqual([]);
    await writeElsewhere(
      page,
      { culture: { ...elsewhere, deletedAt: new Date().toISOString() } },
      "deleted_at",
    );
    await expect(page.getByTestId("culture-not-found")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(heading(page)).toHaveText("Tomates cerises");
  });

  test("axe in light and dark, 44 px targets, and whole at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const long = {
      title: "Anticonstitutionnellement, le figuier lyre du salon",
      notes: `Terreau et billes d'argile.\nhttps://exemple.test/${"chemin-tres-long-".repeat(5)}fin`,
    };
    const plant = await seedFullPlant(page, long);
    const culture = await seedFullCulture(page, {
      ...long,
      variety: "Merveille-des-quatre-saisons-à-graines-noires",
    });
    const PAGES = [
      ["plant", plant, ["title", "notes"]],
      ["culture", culture, ["title", "variety", "locationNote", "notes"]],
    ] as const;
    for (const [kind, row, fields] of PAGES) {
      await test.step(kind, async () => {
        await openPage(page, kind, row);
        for (const where of ["read", "the notes, open"]) {
          if (where !== "read") await openField(page, "notes");
          await expectNoSeriousA11yViolations(page);
          await expectTargets(page);
          await expectApart(page, `${kind}, ${where}`);
        }
        await leaveField(page, "escape");
        await blur(page);

        await setScreen(page, 320, 200);
        await expectWhole(page, `${kind}, read`);
        await expectApart(page, `${kind}, read`);
        for (const field of fields) {
          await openField(page, field);
          await page.keyboard.type("Oh ! ");
          await expectWhole(page, `${kind}, ${field}, open`);
          await expectApart(page, `${kind}, ${field}, open`);
          await leaveField(page, "escape");
          await expect(toast(page)).toBeVisible();
          await undo(page).tap();
          await expect(toast(page)).toHaveCount(0);
          await blur(page);
        }
        await setScreen(page, 390, 100);
      });
    }
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: each field found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    const plant = await seedBarePlant(page);
    await openPage(page, "plant", plant);
    const undoWithKeys = async () => {
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect(toast(page)).toHaveCount(0);
    };

    await tabTo(page, button("title"));
    await expect(page.locator(button("title"))).toHaveAccessibleName("Modifier le nom");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type(" lyrata");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("title"));
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    await undoWithKeys();
    await expect(heading(page)).toHaveText("Ficus");

    await tabTo(page, "[data-testid=plant-location-outdoor]");
    await page.keyboard.press("Space");
    await expect(place(page, "outdoor")).toHaveAttribute("aria-pressed", "true");
    await expect(place(page, "outdoor")).toBeFocused();
    await undoWithKeys();
    await expect(place(page, "indoor")).toHaveAttribute("aria-pressed", "true");

    await tabTo(page, add("notes"));
    await expect(page.locator(add("notes"))).toHaveAccessibleName("Ajouter : notes");
    await page.keyboard.press("Enter");
    await page.keyboard.type("À l'ombre.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("notes"));
    await expect(toast(page)).toContainText(t("plants.edit.added.notes"));
    await undoWithKeys();
    expect(await plantOf(page, plant.id)).toMatchObject({
      title: "Ficus",
      locationTag: "indoor",
      notes: null,
    });

    // A culture with long notes: its variety opens over them, on the screen.
    const culture = await seedBareCulture(page, { notes: "Une ligne.\n".repeat(60).trim() });
    await openPage(page, "culture", culture);
    await tabTo(page, add("variety"));
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toBeInViewport();
    await page.keyboard.type("Rose de Berne");
    await page.keyboard.press("Tab");
    await expect(toast(page)).toContainText(t("plants.edit.added.variety"));
    await undoWithKeys();
    expect((await cultureOf(page, culture.id)).variety).toBeNull();

    await openPage(page, "culture", culture);
    await expectVisibleFocus(page, { include: "main" });
  });
});
