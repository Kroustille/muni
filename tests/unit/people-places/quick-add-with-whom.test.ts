import { describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import {
  createQuickAddActions,
  QuickAddInputError,
  type AddedSouvenir,
  type QuickAddPeoplePort,
  type QuickAddSouvenirPort,
} from "@/application/quick-add/quick-add-actions";
import type { SouvenirLink } from "@/domain/souvenir";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** 017 T1748 (FR-027, research R18): « Avec qui ? » under a souvenir just added in quick add. */

const NOW = Date.parse("2026-12-13T09:00:00.000Z");

function setup(options: { people?: boolean } = {}) {
  const links = new Map<string, SouvenirLink[]>();
  const souvenirs: QuickAddSouvenirPort = {
    createSouvenir: vi.fn(async () => {
      links.set("s1", []);
      return { id: "s1" };
    }),
    addSouvenirLink: vi.fn(async (id: string, link: SouvenirLink) => {
      const current = links.get(id) ?? [];
      if (!current.some((other) => other.kind === link.kind && other.id === link.id)) {
        links.set(id, [...current, link]);
      }
    }),
  };
  const directory = new Map<string, { id: string; name: string }>([
    ["camille", { id: "p-camille", name: "Camille" }],
  ]);
  const people: QuickAddPeoplePort = {
    findOrCreate: vi.fn(async (name: string) => {
      const key = name.trim().toLowerCase();
      const found = directory.get(key);
      if (found) return found;
      const created = { id: `p-${key}`, name: name.trim() };
      directory.set(key, created);
      return created;
    }),
  };
  const items = createItemUseCases({
    repository: new InMemoryItemRepository(),
    idGenerator: { newId: () => "00000017-0000-4000-8000-000000000001" },
    now: () => NOW,
  });
  const actions = createQuickAddActions({
    items,
    catalog: { lookupIsbn: vi.fn(async () => null), movieDetail: vi.fn(async () => null) },
    souvenirs,
    people: options.people === false ? undefined : people,
    now: () => NOW,
  });
  return { actions, links, people, souvenirs };
}

async function addSouvenir(actions: ReturnType<typeof setup>["actions"]): Promise<AddedSouvenir> {
  const entry = await actions.addManual("souvenir", "Pique-nique au parc");
  if (entry.target !== "souvenir") throw new Error("expected a souvenir");
  return entry;
}

describe("quick add « Avec qui ? » (T1748)", () => {
  it("still saves the souvenir in one tap, with nobody", async () => {
    const { actions, links } = setup();
    const entry = await addSouvenir(actions);
    expect(entry.people ?? []).toEqual([]);
    expect(links.get("s1")).toEqual([]);
  });

  it("links a picked person at once and lists it", async () => {
    const { actions, links } = setup();
    const entry = await addSouvenir(actions);
    const updated = await actions.addSouvenirPerson(entry, { id: "p-camille", name: "Camille" });
    expect(updated.people).toEqual([{ id: "p-camille", name: "Camille" }]);
    expect(links.get("s1")).toEqual([{ kind: "person", id: "p-camille" }]);
  });

  it("creates « Nouvelle personne « Léa » » and links her", async () => {
    const { actions, links, people } = setup();
    const entry = await addSouvenir(actions);
    const updated = await actions.addSouvenirPerson(entry, { name: "Léa" });
    expect(people.findOrCreate).toHaveBeenCalledWith("Léa");
    expect(updated.people).toEqual([{ id: "p-léa", name: "Léa" }]);
    expect(links.get("s1")).toEqual([{ kind: "person", id: "p-léa" }]);
  });

  it("reuses the person a typed name already belongs to, and lists each person once", async () => {
    const { actions, links } = setup();
    const first = await actions.addSouvenirPerson(await addSouvenir(actions), { name: "camille" });
    const second = await actions.addSouvenirPerson(first, { id: "p-camille", name: "Camille" });
    expect(second.people).toEqual([{ id: "p-camille", name: "Camille" }]);
    expect(links.get("s1")).toEqual([{ kind: "person", id: "p-camille" }]);
  });

  it("ignores an empty name", async () => {
    const { actions, souvenirs } = setup();
    const entry = await addSouvenir(actions);
    expect(await actions.addSouvenirPerson(entry, { name: "   " })).toEqual(entry);
    expect(souvenirs.addSouvenirLink).not.toHaveBeenCalled();
  });

  it("refuses when people are not wired", async () => {
    const { actions } = setup({ people: false });
    const entry = await addSouvenir(actions);
    await expect(actions.addSouvenirPerson(entry, { name: "Léa" })).rejects.toBeInstanceOf(
      QuickAddInputError,
    );
  });
});
