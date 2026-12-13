import type { Achievement } from "@/domain/achievement";
import { newItem, type Item, type NewItemInput } from "@/domain/item";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import type { Souvenir } from "@/domain/souvenir";
import { buildAchievement, buildSouvenir } from "../memories-growth/fixtures";

/** 017 fixtures: people, places, items with legacy text, souvenirs and réalisations with links. */

export const CREATED = "2026-11-01T10:00:00.000Z";
export const DEVICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const DEVICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** An HLC stamp `${wallMs}-0-${device}`. */
export const stamp = (wallMs: number, device = DEVICE_A): string => `${wallMs}-0-${device}`;

let counter = 0;

/** A fresh uuid per call, readable in failures (`…-0000000000NN`). */
export function nextId(prefix = "0e170000"): string {
  counter += 1;
  return `${prefix}-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
}

export function buildPerson(overrides: Partial<Person> = {}): Person {
  return {
    id: nextId("9e750000"),
    name: "Camille",
    note: null,
    mergedIntoId: null,
    createdAt: CREATED,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

export function buildPlace(overrides: Partial<Place> = {}): Place {
  return {
    id: nextId("91ace000"),
    name: "Strasbourg",
    note: null,
    mergedIntoId: null,
    createdAt: CREATED,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

export function buildItem(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  return newItem({
    id: nextId("17e30000"),
    title: `${input.type} ${counter}`,
    createdAt: CREATED,
    ...input,
  });
}

/** A book recommended (legacy text) by `name`, optionally lent to `loanedTo` since `loanedAt`. */
export function legacyBook(recommendedBy: string | null, extra: Partial<NewItemInput> = {}): Item {
  return buildItem({ type: "book", recommendedBy, ...extra });
}

export function souvenirWith(overrides: Partial<Souvenir> = {}): Souvenir {
  return buildSouvenir({ id: nextId("50e70000"), ...overrides });
}

export function achievementWith(overrides: Partial<Achievement> = {}): Achievement {
  return buildAchievement({ id: nextId("ac700000"), origin: "manual", ...overrides });
}
