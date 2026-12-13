import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import { compareHlc } from "@/domain/clock";
import { RECOMMENDER_ITEM_TYPES } from "@/domain/entity-link";
import { displaySpelling, entityNameKey } from "@/domain/entity-name-key";
import type { Item, ItemPatch, ItemType } from "@/domain/item";
import { MAX_LINKS } from "@/domain/memories-growth-shared";
import {
  GENESIS_STAMP,
  entityIdForName,
  type NamedEntity,
  type NamedEntityKind,
} from "@/domain/named-entity";
import { PERSON_NAME_MAX, personSchema, type Person } from "@/domain/person";
import { PLACE_NAME_MAX, placeSchema, type Place } from "@/domain/place";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { canonicalId } from "./resolve-merged";

/**
 * Client-side reconcile of legacy free text (017 FR-018–FR-020, data-model § Migration): the
 * « Conseillé par » and « Prêté à » text of items and the souvenir's place become links to
 * Personnes and Lieux. Deterministic (same name → same id on every device), idempotent (no text
 * left, so a second run writes nothing) and lossless (every name kept, loan days kept, a long
 * name whole in the note). Runs after pulls and on start, never blocking the UI.
 */

export type ReconcileDeps = {
  items: {
    /** Live items. */
    list(): Promise<Item[]>;
    /** The raw item write (stamps changed fields, queues the row): no celebration. */
    update(id: string, patch: ItemPatch): Promise<Item>;
  };
  souvenirs?: {
    list(): Promise<Souvenir[]>;
    update(id: string, patch: { place: null; links: SouvenirLink[] }): Promise<Souvenir>;
  };
  persons: SyncedLocalStore<Person>;
  places: SyncedLocalStore<Place>;
  now: () => number;
};

type TextField = "recommendedBy" | "loanedTo";
type RoleField = "recommendedByPersonId" | "loanedToPersonId";

const TEXT_TO_ROLE: Record<TextField, RoleField> = {
  recommendedBy: "recommendedByPersonId",
  loanedTo: "loanedToPersonId",
};

function textFieldsOf(type: ItemType): TextField[] {
  const fields: TextField[] = [];
  if ((RECOMMENDER_ITEM_TYPES as readonly ItemType[]).includes(type)) fields.push("recommendedBy");
  if (type === "book") fields.push("loanedTo");
  return fields;
}

/** The spelling most used for a key; ties go to the first in French order. */
function displayName(spellings: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const spelling of spellings) counts.set(spelling, (counts.get(spelling) ?? 0) + 1);
  return [...counts.entries()].sort(
    ([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, "fr"),
  )[0]![0];
}

/** True when the legacy text was written after the person field (an older client, FR-020). */
function textIsNewer(item: Item, text: TextField): boolean {
  const role = TEXT_TO_ROLE[text];
  // `undefined`: a row stored before 017, which has no person yet.
  if (item[role] == null) return true;
  const textStamp = item.fieldsUpdatedAt[text];
  const roleStamp = item.fieldsUpdatedAt[role];
  if (textStamp === undefined) return false;
  if (roleStamp === undefined) return true;
  try {
    return compareHlc(textStamp, roleStamp) > 0;
  } catch {
    return false;
  }
}

type Groups = Map<string, string[]>;

function collect(groups: Groups, key: string, text: string): void {
  if (key === "") return;
  const spellings = groups.get(key) ?? [];
  spellings.push(displaySpelling(text));
  groups.set(key, spellings);
}

/**
 * Ensures the entity of each name key exists and returns, per key, the id its references take:
 * the live entity of that name already there (made in the app, so « strasbourg » joins the
 * « Strasbourg » picked yesterday; the smallest id when there are several, the same on every
 * device), else the migration's own row (the survivor of a merge; a plain tombstone is linked
 * anyway and shows « supprimé »), else a new one.
 */
async function ensureEntities<T extends NamedEntity>(
  kind: NamedEntityKind,
  groups: Groups,
  store: SyncedLocalStore<T>,
  model: { nameMax: number; parse(row: unknown): T },
  now: () => number,
): Promise<{ targets: Map<string, string>; created: number }> {
  const targets = new Map<string, string>();
  if (groups.size === 0) return { targets, created: 0 };
  const rows = new Map((await store.list(true)).map((row) => [row.id, row as NamedEntity]));
  const liveByKey = new Map<string, string>();
  for (const row of rows.values()) {
    if (row.deletedAt !== null || row.mergedIntoId !== null) continue;
    const key = entityNameKey(row.name);
    const current = liveByKey.get(key);
    if (current === undefined || row.id < current) liveByKey.set(key, row.id);
  }
  let created = 0;
  for (const [key, spellings] of groups) {
    const live = liveByKey.get(key);
    if (live !== undefined) {
      targets.set(key, live);
      continue;
    }
    const name = displayName(spellings);
    const id = await entityIdForName(kind, name);
    if (!rows.has(id)) {
      const cut = name.length > model.nameMax;
      const row = model.parse({
        id,
        name: cut ? name.slice(0, model.nameMax).trimEnd() : name,
        note: cut ? name : null,
        mergedIntoId: null,
        createdAt: new Date(now()).toISOString(),
        deletedAt: null,
        fieldsUpdatedAt: {
          name: GENESIS_STAMP,
          note: GENESIS_STAMP,
          mergedIntoId: GENESIS_STAMP,
          deletedAt: GENESIS_STAMP,
        },
      });
      await store.upsert(row);
      rows.set(id, row);
      created += 1;
    }
    targets.set(key, canonicalId(id, rows));
  }
  return { targets, created };
}

export async function reconcileLegacyText(deps: ReconcileDeps): Promise<{ changed: number }> {
  const items = (await deps.items.list()).filter((item) => item.deletedAt === null);
  const souvenirs = deps.souvenirs
    ? (await deps.souvenirs.list()).filter((souvenir) => souvenir.deletedAt === null)
    : [];

  const peopleGroups: Groups = new Map();
  for (const item of items) {
    for (const field of textFieldsOf(item.type)) {
      const text = item[field];
      if (text !== null && textIsNewer(item, field))
        collect(peopleGroups, entityNameKey(text), text);
    }
  }
  const placeGroups: Groups = new Map();
  for (const souvenir of souvenirs) {
    if (souvenir.place !== null) {
      collect(placeGroups, entityNameKey(souvenir.place), souvenir.place);
    }
  }

  const people = await ensureEntities(
    "person",
    peopleGroups,
    deps.persons,
    { nameMax: PERSON_NAME_MAX, parse: (row) => personSchema.parse(row) },
    deps.now,
  );
  const places = await ensureEntities(
    "place",
    placeGroups,
    deps.places,
    { nameMax: PLACE_NAME_MAX, parse: (row) => placeSchema.parse(row) },
    deps.now,
  );
  let changed = people.created + places.created;

  for (const item of items) {
    const patch: ItemPatch = {};
    for (const field of textFieldsOf(item.type)) {
      const text = item[field];
      if (text === null) continue;
      patch[field] = null;
      const target = textIsNewer(item, field) ? people.targets.get(entityNameKey(text)) : undefined;
      if (target !== undefined) patch[TEXT_TO_ROLE[field]] = target;
    }
    if (Object.keys(patch).length === 0) continue;
    await deps.items.update(item.id, patch);
    changed += 1;
  }

  for (const souvenir of souvenirs) {
    if (souvenir.place === null || deps.souvenirs === undefined) continue;
    const target = places.targets.get(entityNameKey(souvenir.place));
    const link: SouvenirLink | null = target === undefined ? null : { kind: "place", id: target };
    const linked =
      link === null ||
      souvenir.links.some((existing) => existing.kind === "place" && existing.id === link.id);
    // No room for the place: the text stays (lossless) until a link is removed.
    if (!linked && souvenir.links.length >= MAX_LINKS) continue;
    await deps.souvenirs.update(souvenir.id, {
      place: null,
      links: linked ? souvenir.links : [...souvenir.links, link!],
    });
    changed += 1;
  }

  return { changed };
}
