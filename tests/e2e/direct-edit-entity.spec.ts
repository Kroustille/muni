import { expect, test, type Page } from "@playwright/test";

import { recommenderLabel } from "../../src/components/fields/labels";
import { NAMED_ENTITY_NOTE_MAX } from "../../src/domain/named-entity";
import { PERSON_NAME_MAX, personToWire, type Person } from "../../src/domain/person";
import { PLACE_NAME_MAX, placeToWire, type Place } from "../../src/domain/place";
import type { Item } from "../../src/domain/item";
import type { Souvenir } from "../../src/domain/souvenir";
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
  seedBareBook,
  seedBareSouvenir,
  seedFullBook,
  seedPerson,
  seedPlace,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { closePicker, picker } from "./people-places-helpers";
import { buildSouvenir, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 stage 4 (T2883): a person's and a place's name and « un mot » are changed where they are
 * read. A name is never empty, may be someone else's (017 FR-016 then offers to merge), and shows
 * everywhere at once.
 */

const NOTE = "Ma cousine.\nToujours partante.";

const KINDS = {
  person: {
    route: "/people",
    store: "persons",
    outbox: "personOutbox",
    seed: seedPerson,
    max: PERSON_NAME_MAX,
    tooLong: "people.error.name_too_long",
  },
  place: {
    route: "/places",
    store: "places",
    outbox: "placeOutbox",
    seed: seedPlace,
    max: PLACE_NAME_MAX,
    tooLong: "places.error.name_too_long",
  },
} as const;
type Kind = keyof typeof KINDS;
const BOTH = ["person", "place"] as const;

const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const nameOf = (page: Page, kind: Kind = "person") => page.getByTestId(`${kind}-name-title`);
const noteOf = (page: Page, kind: Kind = "person") => page.getByTestId(`${kind}-note-text`);
const addNote = (page: Page) => page.locator(add("note"));

const stored = async (page: Page, id: string, kind: Kind = "person") =>
  (await storedRow<Person | Place>(page, KINDS[kind].store, id))!;

async function openPage(page: Page, entity: Person | Place, kind: Kind = "person"): Promise<void> {
  await page.goto(`${KINDS[kind].route}/${entity.id}`);
  await expect(nameOf(page, kind)).toHaveText(entity.name);
}

/** « Annuler », while it is there, then nothing left of the toast. */
async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device writes them; this one receives them with its next sync. */
async function writeElsewhere(
  page: Page,
  rows: { persons?: Person[]; places?: Place[] },
  fields: readonly string[],
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const fields_updated_at = Object.fromEntries(fields.map((field) => [field, stamp]));
  const response = await page.request.post("/api/sync/people-places/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      persons: (rows.persons ?? []).map((row) => ({ ...personToWire(row), fields_updated_at })),
      places: (rows.places ?? []).map((row) => ({ ...placeToWire(row), fields_updated_at })),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  // A sync already running takes this request for itself and may have read before the push: ask
  // again until the rows are here.
  const ids = [
    ...(rows.persons ?? []).map((row) => ["persons", row.id] as const),
    ...(rows.places ?? []).map((row) => ["places", row.id] as const),
  ];
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      const here = await Promise.all(
        ids.map(([store, id]) => storedRow<Person | Place>(page, store, id)),
      );
      return here.every((row) => Object.values(row?.fieldsUpdatedAt ?? {}).includes(stamp));
    })
    .toBe(true);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  for (const kind of BOTH) {
    const { seed, outbox, max, tooLong } = KINDS[kind];

    test(`offline, a ${kind}: the name, then the word, changed, emptied and undone`, async ({
      page,
    }) => {
      await signInReady(page);
      const entity = await seed(page, "Chez Léa", { note: NOTE });
      await openPage(page, entity, kind);
      await page.context().setOffline(true);
      const tops = () =>
        page.evaluate(
          (testIds) =>
            testIds.map((testId) =>
              Math.round(
                document.querySelector(`[data-testid=${testId}]`)!.getBoundingClientRect().top,
              ),
            ),
          [`${kind}-name-title`, `${kind}-note-text`, `${kind}-empty`, `${kind}-link-picker`],
        );
      const before = await tops();

      await openField(page, "name");
      expect(await tops()).toEqual(before);
      await input(page).fill("  Chez   Léa et Tom ");
      await leaveField(page, "enter");
      await expect(nameOf(page, kind)).toHaveText("Chez Léa et Tom");
      await expect(toast(page)).toContainText(t("edit.saved.name"));
      const renamed = await stored(page, entity.id, kind);
      expect(renamed).toMatchObject({ name: "Chez Léa et Tom", note: NOTE });
      expect(Object.keys(renamed.fieldsUpdatedAt)).toEqual(["name"]);
      await undoing(page, t("edit.saved.name"));
      await expect(nameOf(page, kind)).toHaveText("Chez Léa");
      expect((await stored(page, entity.id, kind)).name).toBe("Chez Léa");

      // Return makes a line in the word; « OK » takes its row, nothing else moves.
      await openField(page, "note");
      expect((await tops()).map((top, index) => top - before[index]!)).toEqual([0, 0, 44, 44]);
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Et drôle.");
      await leaveField(page, "ok");
      await expect(toast(page)).toContainText(t("edit.saved.note"));
      expect((await stored(page, entity.id, kind)).note).toBe(`${NOTE}\nEt drôle.`);
      await undoing(page, t("edit.saved.note"));
      await expect(noteOf(page, kind)).toHaveText(NOTE);

      await typeInField(page, "note", " \n ");
      await leaveField(page, "tap");
      await expect(toast(page)).toContainText(t("edit.removed.note"));
      await expect(noteOf(page, kind)).toHaveCount(0);
      await expect(addNote(page)).toBeVisible();
      expect((await stored(page, entity.id, kind)).note).toBeNull();
      await undoing(page, t("edit.removed.note"));
      await expect(noteOf(page, kind)).toHaveText(NOTE);
      expect(await stored(page, entity.id, kind)).toMatchObject({ name: "Chez Léa", note: NOTE });
      expect(await outboxIds(page, outbox)).toEqual([entity.id]);
      await page.context().setOffline(false);
    });

    test(`a ${kind}'s name is never empty, and nothing is ever cut`, async ({ page }) => {
      await signInReady(page);
      const entity = await seed(page, "Chez Léa");
      await openPage(page, entity, kind);
      await typeInField(page, "name", "   ");
      await leaveField(page, "enter");
      await expect(nameOf(page, kind)).toHaveText("Chez Léa");
      await expect(page.getByTestId("edit-message")).toHaveText(t("edit.nameBack"));
      await expect(toast(page)).toHaveCount(0);

      const long = "a".repeat(max + 1);
      await typeInField(page, "name", long);
      await leaveField(page, "enter");
      await expect(page.getByTestId("edit-message")).toHaveText(t(tooLong));
      await expect(input(page)).toHaveValue(long);
      await page.getByTestId("edit-revert").click();
      await expect(input(page)).toHaveValue("Chez Léa");
      await leaveField(page, "enter");
      await expect(input(page)).toHaveCount(0);

      await addNote(page).tap();
      await input(page).fill("b".repeat(NAMED_ENTITY_NOTE_MAX + 1));
      await leaveField(page, "ok");
      await expect(page.getByTestId("edit-message")).toHaveText(t("people.error.note_too_long"));
      await input(page).fill("Au bord de l'eau.");
      await leaveField(page, "ok");
      await expect(toast(page)).toContainText(t("edit.added.note"));
      expect(await stored(page, entity.id, kind)).toMatchObject({
        name: "Chez Léa",
        note: "Au bord de l'eau.",
      });
    });

    test(`« ⋯ » of a ${kind} no longer edits; « Supprimer » can be undone`, async ({ page }) => {
      await signInReady(page);
      const entity = await seed(page, "Chez Léa");
      await openPage(page, entity, kind);
      await page.getByTestId(`${kind}-menu`).tap();
      const menu = page.getByTestId(`${kind}-menu-sheet`);
      await expect(menu.getByRole("listitem")).toHaveText([
        t("people.menu.merge"),
        t("people.menu.delete"),
      ]);
      await page.getByTestId(`${kind}-menu-delete`).tap();
      await expect(page).toHaveURL(new RegExp(`${KINDS[kind].route}$`, "u"));
      await expect(page.getByTestId(`${kind}-row`)).toHaveCount(0);
      await undo(page).tap();
      await expect(page.getByTestId(`${kind}-row`)).toHaveCount(1);
      expect((await stored(page, entity.id, kind)).deletedAt).toBeNull();
    });
  }

  test("a name someone else has: saved, then the list offers to merge them; « Annuler » parts them", async ({
    page,
  }) => {
    await signInReady(page);
    await seedPerson(page, "Élodie");
    const other = await seedPerson(page, "Lo", { note: "Du club." });
    await openPage(page, other);
    await typeInField(page, "name", "elodie");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    await expect(page.getByTestId("edit-message")).toHaveCount(0);
    expect(await stored(page, other.id)).toMatchObject({ name: "elodie", note: "Du club." });

    // « Fusionner avec… » puts the other one first, as « Doublon possible ».
    await page.getByTestId("person-menu").tap();
    await page.getByTestId("person-menu-merge").tap();
    await expect(page.getByTestId("merge-candidate").first()).toContainText("Élodie");
    await expect(page.getByTestId("duplicate-tag")).toHaveCount(1);
    await page.keyboard.press("Escape");

    await page.getByTestId("detail-back").tap();
    await expect(page.getByTestId("duplicate-tag")).toHaveCount(2);
    await undo(page).tap();
    await expect(page.getByTestId("duplicate-tag")).toHaveCount(0);
    await expect(page.getByTestId("person-row")).toHaveCount(2);
    expect(await stored(page, other.id)).toMatchObject({ name: "Lo", note: "Du club." });
  });

  test("a new name shows at once wherever the person or the place is named", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { book, recommender, borrower } = await seedFullBook(page);
    const lake = await seedPlace(page, "Lac");
    const souvenir: Souvenir = {
      ...buildSouvenir("Baignade", parisDateKey()),
      links: [
        { kind: "person", id: recommender.id },
        { kind: "place", id: lake.id },
      ],
    };
    await seedLocal(page, { souvenirs: [souvenir] });
    for (const [entity, kind, name] of [
      [recommender, "person", "Camille Durand"],
      [borrower, "person", "Alexandre"],
      [lake, "place", "Lac d'Annecy"],
    ] as const) {
      await openPage(page, entity, kind);
      await typeInField(page, "name", name);
      await leaveField(page, "enter");
      await expect.poll(async () => (await stored(page, entity.id, kind)).name).toBe(name);
    }

    // The toast follows to the next page: undone there, the old name is back there too.
    await openPage(page, { ...lake, name: "Lac d'Annecy" }, "place");
    await typeInField(page, "name", "Lac Léman");
    await leaveField(page, "enter");
    await expect.poll(async () => (await stored(page, lake.id, "place")).name).toBe("Lac Léman");
    await expect(toast(page)).toBeVisible();
    await page.goto(`/souvenirs/${souvenir.id}`);
    await expect(page.getByTestId("souvenir-entity-chip")).toHaveText([
      "Camille Durand",
      "Lac Léman",
    ]);
    await undo(page).tap();
    await expect(page.getByTestId("souvenir-entity-chip")).toHaveText([
      "Camille Durand",
      "Lac d'Annecy",
    ]);
    await page.goto(`/items/${book.id}`);
    await expect(page.getByTestId("detail-recommended-by")).toHaveText(
      recommenderLabel("Camille Durand"),
    );
    await expect(fieldBox(page, "loan")).toContainText("Alexandre");
    await page.goto("/search");
    await page.getByPlaceholder(t("search.placeholder")).fill("durand");
    await expect(page.getByTestId("search-result-person")).toHaveCount(1);
    await page.getByPlaceholder(t("search.placeholder")).fill("annecy");
    await expect(page.getByTestId("search-result-place")).toHaveCount(1);
  });

  test("« Relier à… »: each pick is saved at once, one toast undoes the whole sheet", async ({
    page,
  }) => {
    await signInReady(page);
    const lea = await seedPerson(page, "Léa");
    const book = await seedBareBook(page, "Vol de nuit");
    const walk = await seedBareSouvenir(page, "Balade au lac");
    await openPage(page, lea);
    await page.getByTestId("person-link-picker").tap();
    await expect(picker(page).getByTestId("link-picker-done")).toHaveCount(0);
    const pick = (title: string) =>
      picker(page).getByTestId("link-picker-result").filter({ hasText: title }).tap();
    await pick("Balade au lac");
    await pick("Vol de nuit");
    const links = async () => [
      (await storedRow<Souvenir>(page, "souvenirs", walk.id))?.links ?? [],
      (await storedRow<Item>(page, "items", book.id))?.links ?? [],
    ];
    const link = { kind: "person", id: lea.id };
    await expect.poll(links).toEqual([[link], [link]]);
    await closePicker(page);
    await expect(page.getByTestId("linked-row")).toHaveCount(2);
    await undoing(page, t("edit.saved.links"));
    await expect(page.getByTestId("person-empty")).toBeVisible();
    expect(await links()).toEqual([[], []]);
  });

  test("deleted on another device: the page says so, and brings it back", async ({ page }) => {
    await signInReady(page);
    const lea = await seedPerson(page, "Léa", { note: NOTE });
    await openPage(page, lea);
    await writeElsewhere(page, { persons: [{ ...lea, deletedAt: new Date().toISOString() }] }, [
      "deleted_at",
    ]);
    await expect(page.getByTestId("person-gone")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(nameOf(page)).toHaveText("Léa");
    expect((await stored(page, lea.id)).deletedAt).toBeNull();
  });

  test("merged on another device: the page leads to the other one, unless words were being typed", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const camille = await seedPerson(page, "Camille");
    const mergedElsewhere = (person: Person) =>
      writeElsewhere(
        page,
        {
          persons: [
            camille,
            { ...person, mergedIntoId: camille.id, deletedAt: new Date().toISOString() },
          ],
        },
        ["merged_into_id", "deleted_at"],
      );
    const isMerged = async (id: string) => (await stored(page, id)).mergedIntoId !== null;

    const cam = await seedPerson(page, "Cam");
    await openPage(page, cam);
    await mergedElsewhere(cam);
    await expect(page).toHaveURL(new RegExp(`/people/${camille.id}$`, "u"));
    await expect(nameOf(page)).toHaveText("Camille");

    // Words typed meanwhile: the field stays, says so, and « Restaurer » keeps them.
    const mimi = await seedPerson(page, "Mimi");
    await openPage(page, mimi);
    await addNote(page).tap();
    await page.keyboard.type("Celle du club de lecture.");
    await mergedElsewhere(mimi);
    await expect.poll(() => isMerged(mimi.id)).toBe(true);
    await expect(input(page)).toHaveValue("Celle du club de lecture.");
    await leaveField(page, "ok");
    await page.getByTestId("edit-gone").waitFor();
    await page.getByTestId("edit-gone-restore").tap();
    await expect(noteOf(page)).toHaveText("Celle du club de lecture.");
    await expect.poll(() => isMerged(mimi.id)).toBe(false);
    expect(await stored(page, mimi.id)).toMatchObject({
      name: "Mimi",
      note: "Celle du club de lecture.",
      deletedAt: null,
    });

    // Left by going away: the page doesn't lead to the other one before the words are decided.
    const mila = await seedPerson(page, "Mila");
    await openPage(page, mila);
    await typeInField(page, "name", "Mila B.");
    await mergedElsewhere(mila);
    await expect.poll(() => isMerged(mila.id)).toBe(true);
    await page.goto("/people");
    await page.goto(`/people/${mila.id}`);
    await expect(page.getByTestId("person-gone")).toContainText("« Camille »");
    await expect(page.getByRole("link", { name: t("edit.openPage") })).toHaveAttribute(
      "href",
      `/people/${camille.id}`,
    );
    await page.getByTestId("edit-gone-restore").tap();
    await page.getByTestId("edit-found-resume").tap();
    await expect(input(page)).toHaveValue("Mila B.");
    await leaveField(page, "enter");
    await expect(nameOf(page)).toHaveText("Mila B.");
  });

  test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      });
    };
    const bare = await seedPlace(page, "Annecy");
    await openPage(page, bare, "place");
    await check("bare, with the hint");
    await addNote(page).tap();
    await expect(input(page)).toBeFocused();
    await check("the word, open and empty");

    const { recommender } = await seedFullBook(page);
    await seedLocal(page, { persons: [{ ...recommender, note: NOTE }] });
    await openPage(page, recommender);
    await expect(page.getByTestId("person-linked-recommended_by")).toBeVisible();
    await check("filled");
    await typeInField(page, "name", "Camille Durand");
    await check("the name, open");
    await leaveField(page, "tap");
    await expect(toast(page)).toBeVisible();
    await toast(page).hover();
    await check("with the toast");
    await page.getByTestId("person-menu").tap();
    await expect(page.getByTestId("person-menu-sheet")).toBeVisible();
    await check("« ⋯ »");
  });

  test("whole at 320 px and 200 % text", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const person = await seedPerson(page, "Marie-Anticonstitutionnellement Développement-Durable", {
      note: `Rencontrée au club\nhttps://exemple.test/${"chemin-tres-long-".repeat(5)}fin`,
    });
    await openPage(page, person);
    await setScreen(page, 320, 200);
    for (const field of ["name", "note"]) {
      await expectWhole(page, `${field}, read`);
      await expectApart(page, `${field}, read`);
      await openField(page, field);
      await page.keyboard.type("Oh ! ");
      await expectWhole(page, `${field}, open`);
      await expectApart(page, `${field}, open`);
      await leaveField(page, "escape");
      await expect(toast(page)).toBeVisible();
      await expectWhole(page, `${field}, toast`);
      await undo(page).tap();
      await expect(toast(page)).toHaveCount(0);
    }
    const bare = await seedPlace(page, "Annecy");
    await openPage(page, bare, "place");
    await setScreen(page, 320, 200);
    await expect(addNote(page)).toBeVisible();
    await expectWhole(page, "bare");
    await page.getByTestId("place-link-picker").tap();
    await expect(picker(page)).toBeVisible();
    await expectWhole(page, "« Relier à… »");
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: each field found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    const lea = await seedPerson(page, "Léa");
    await openPage(page, lea);
    const undoWithKeys = async () => {
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect(toast(page)).toHaveCount(0);
      await expect.poll(() => stored(page, lea.id)).toMatchObject({ name: "Léa", note: null });
    };

    await tabTo(page, button("name"));
    await expect(page.locator(button("name"))).toHaveText("Modifier le nom");
    await expectApart(page, "« Modifier le nom »");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type(" Martin");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("name"));
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    expect((await stored(page, lea.id)).name).toBe("Léa Martin");
    await undoWithKeys();

    await openPage(page, lea);
    await tabTo(page, add("note"));
    await expect(addNote(page)).toHaveAccessibleName("Ajouter : un mot");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type("Ma cousine.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("note"));
    await expect(toast(page)).toContainText(t("edit.added.note"));
    expect((await stored(page, lea.id)).note).toBe("Ma cousine.");
    await undoWithKeys();

    await openPage(page, lea);
    await expectVisibleFocus(page, { include: "main" });
  });
});
