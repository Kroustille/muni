import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import {
  createPeopleLinkActions,
  itemPeoplePatch,
  itemPeopleSelection,
  moveRole,
  type PickedEntity,
} from "@/application/people-places/link-actions";
import type { SouvenirLink } from "@/domain/souvenir";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { buildItem, buildPerson, buildPlace } from "./fixtures";

const TODAY = "2026-12-13";
const camille = buildPerson({ name: "Camille" }).id;
const lea = buildPerson({ name: "Léa" }).id;
const strasbourg = buildPlace().id;

const person = (id: string, role: PickedEntity["role"] = "linked"): PickedEntity => ({
  ref: { kind: "person", id },
  role,
});
const place = (id: string): PickedEntity => ({ ref: { kind: "place", id }, role: "linked" });

describe("the item's people as the picker shows them (FR-007)", () => {
  it("lists role holders first, then simple links, each once", () => {
    const book = buildItem({
      type: "book",
      recommendedByPersonId: camille,
      loanedToPersonId: lea,
      loanedAt: "2026-11-08",
      links: [
        { kind: "place", id: strasbourg },
        { kind: "person", id: camille },
      ],
    });
    expect(itemPeopleSelection(book)).toEqual([
      person(camille, "recommended_by"),
      person(lea, "loaned_to"),
      place(strasbourg),
    ]);
  });
});

describe("item patch from a picker selection (canonical owner: the item)", () => {
  const book = buildItem({ type: "book" });

  it("writes simple links, the recommender and the loan (dated today)", () => {
    expect(
      itemPeoplePatch(
        book,
        [person(camille, "recommended_by"), person(lea, "loaned_to"), place(strasbourg)],
        TODAY,
      ),
    ).toEqual({
      links: [{ kind: "place", id: strasbourg }],
      recommendedByPersonId: camille,
      recommendedBy: null,
      loanedToPersonId: lea,
      loanedTo: null,
      loanedAt: TODAY,
    });
  });

  it("keeps the loan date when the borrower stays, clears it when no one holds the book", () => {
    const lent = buildItem({ type: "book", loanedToPersonId: lea, loanedAt: "2026-11-08" });
    expect(itemPeoplePatch(lent, [person(lea, "loaned_to")], TODAY)).toMatchObject({
      loanedToPersonId: lea,
      loanedAt: "2026-11-08",
    });
    expect(itemPeoplePatch(lent, [person(lea)], TODAY)).toMatchObject({
      links: [{ kind: "person", id: lea }],
      loanedToPersonId: null,
      loanedAt: null,
    });
  });

  it("keeps roles to the types that hold them: a recipe's recommender is a simple link", () => {
    const recipe = buildItem({ type: "recipe" });
    expect(itemPeoplePatch(recipe, [person(camille, "recommended_by")], TODAY)).toEqual({
      links: [{ kind: "person", id: camille }],
    });
    const movie = buildItem({ type: "movie" });
    expect(itemPeoplePatch(movie, [person(lea, "loaned_to")], TODAY)).toEqual({
      links: [{ kind: "person", id: lea }],
      recommendedByPersonId: null,
      recommendedBy: null,
    });
  });

  it("refuses more than 20 links", () => {
    const many = Array.from({ length: 21 }, (_, index) =>
      place(`91ace000-0000-4000-8000-${String(index).padStart(12, "0")}`),
    );
    expect(() => itemPeoplePatch(book, many, TODAY)).toThrow(/20/);
  });
});

describe("one person per role (research R6)", () => {
  it("moves the previous holder back to a simple link, visibly", () => {
    const selection = [person(lea, "recommended_by"), person(camille)];
    expect(moveRole(selection, camille, "recommended_by")).toEqual([
      person(lea),
      person(camille, "recommended_by"),
    ]);
    expect(moveRole(selection, lea, "linked")).toEqual([person(lea), person(camille)]);
  });
});

describe("people link actions", () => {
  function setup() {
    const repository = new InMemoryItemRepository();
    let counter = 0;
    const items = createItemUseCases({
      repository,
      idGenerator: {
        newId: () => `17e30000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`,
      },
      now: () => Date.parse("2026-12-13T10:00:00.000Z"),
    });
    const souvenirLinks: { id: string; link: SouvenirLink; op: "link" | "unlink" }[] = [];
    const actions = createPeopleLinkActions({
      items,
      souvenirs: {
        linkSouvenir: async (id, link) => void souvenirLinks.push({ id, link, op: "link" }),
        unlinkSouvenir: async (id, link) => void souvenirLinks.push({ id, link, op: "unlink" }),
      },
      today: () => TODAY,
    });
    return { items, actions, souvenirLinks };
  }

  it("writes only the item fields that changed", async () => {
    const { items, actions } = setup();
    const book = await items.createItem("book", "L'Anomalie");
    const saved = await actions.applyItemPeople(book.id, [person(camille, "recommended_by")]);
    expect(saved.recommendedByPersonId).toBe(camille);
    expect(Object.keys(saved.fieldsUpdatedAt)).toContain("recommendedByPersonId");
    expect(saved.fieldsUpdatedAt.loanedAt).toBe(book.fieldsUpdatedAt.loanedAt);
  });

  it("from a person page: adds the person to picked items and souvenirs, removes everywhere", async () => {
    const { items, actions, souvenirLinks } = setup();
    const kept = await items.createItem("book", "Gardé", { recommendedByPersonId: camille });
    const added = await items.createItem("recipe", "Ajoutée");
    const entity = { kind: "person" as const, id: camille };

    await actions.applyEntityItems(entity, [kept.id], [added.id]);
    expect((await items.getItem(added.id))!.links).toEqual([{ kind: "person", id: camille }]);
    expect(await items.getItem(kept.id)).toMatchObject({
      recommendedByPersonId: null,
      links: null,
    });

    await actions.applyEntitySouvenirs(entity, ["s1"], ["s2"]);
    expect(souvenirLinks).toEqual([
      { id: "s2", link: { kind: "person", id: camille }, op: "link" },
      { id: "s1", link: { kind: "person", id: camille }, op: "unlink" },
    ]);
  });

  it("from a place page: the place is a simple link on items and souvenirs (US3)", async () => {
    const { items, actions, souvenirLinks } = setup();
    const recipe = await items.createItem("recipe", "Tarte flambée", {
      links: [{ kind: "person", id: camille }],
    });
    const entity = { kind: "place" as const, id: strasbourg };

    await actions.applyEntityItems(entity, [], [recipe.id]);
    expect((await items.getItem(recipe.id))!.links).toEqual([
      { kind: "person", id: camille },
      { kind: "place", id: strasbourg },
    ]);
    // Picking it again changes nothing; removing it keeps the person.
    await actions.applyEntityItems(entity, [], [recipe.id]);
    expect((await items.getItem(recipe.id))!.links).toHaveLength(2);
    await actions.applyEntityItems(entity, [recipe.id], []);
    expect((await items.getItem(recipe.id))!.links).toEqual([{ kind: "person", id: camille }]);

    await actions.applyEntitySouvenirs(entity, [], ["s1", "s2"]);
    expect(souvenirLinks).toEqual([
      { id: "s1", link: { kind: "place", id: strasbourg }, op: "link" },
      { id: "s2", link: { kind: "place", id: strasbourg }, op: "link" },
    ]);
  });

  it("from an item: a place never takes a role, even when asked", async () => {
    const { items, actions } = setup();
    const book = await items.createItem("book", "Les Années");
    const saved = await actions.applyItemPeople(book.id, [
      { ref: { kind: "place", id: strasbourg }, role: "loaned_to" },
    ]);
    expect(saved).toMatchObject({
      links: [{ kind: "place", id: strasbourg }],
      loanedToPersonId: null,
      loanedAt: null,
    });
  });
});
