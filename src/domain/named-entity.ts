import { z } from "zod";

import { deterministicUuid, PEOPLE_PLACES_NAMESPACE } from "./deterministic-uuid";
import { displaySpelling, entityNameKey } from "./entity-name-key";
import { mergeLwwWire } from "./fitness/merge-lww";
import { createSnakeCodec, timestampSchema } from "./memories-growth-shared";
import { knownFieldStamps } from "./wire-tolerance";

/**
 * People and places (017) share one shape: a name, an optional note in the user's own words, a
 * merge pointer and soft delete. Synced with per-field HLC LWW, like 015's entities.
 */

export const NAMED_ENTITY_NOTE_MAX = 2000;

/**
 * Stamp of every field of a row the reconcile creates from legacy text (research R7): older than
 * any real HLC stamp, so a rename or a note written anywhere wins over a late re-creation.
 */
export const GENESIS_STAMP = "0-0-migration";

export type NamedEntityKind = "person" | "place";

export type PeoplePlacesErrorCode =
  "name_required" | "name_too_long" | "note_too_long" | "merge_self" | "merge_target" | "not_found";

/** A people/places write that cannot be saved; `code` maps to a French message in the UI. */
export class PeoplePlacesError extends Error {
  constructor(readonly code: PeoplePlacesErrorCode) {
    super(`people-places: ${code}`);
    this.name = "PeoplePlacesError";
  }
}

export type NamedEntity = {
  id: string;
  name: string;
  note: string | null;
  /** Set by a merge: references to this entity resolve to that one (≤ 5 hops). */
  mergedIntoId: string | null;
  createdAt: string;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

/** Trimmed note, null when blank; at most 2 000 characters. */
export function cleanEntityNote(raw: string | null | undefined): string | null {
  const note = raw?.trim() ?? "";
  if (note === "") return null;
  if (note.length > NAMED_ENTITY_NOTE_MAX) throw new PeoplePlacesError("note_too_long");
  return note;
}

/** The id every device derives for a person or place named `name` by the reconcile. */
export function entityIdForName(kind: NamedEntityKind, name: string): Promise<string> {
  return deterministicUuid(PEOPLE_PLACES_NAMESPACE, `${kind}:${entityNameKey(name)}`);
}

export const personIdForName = (name: string): Promise<string> => entityIdForName("person", name);
export const placeIdForName = (name: string): Promise<string> => entityIdForName("place", name);

const MERGED_FIELDS = ["name", "note", "merged_into_id", "deleted_at"] as const;
const KNOWN_FIELDS: ReadonlySet<string> = new Set(["name", "note", "mergedIntoId", "deletedAt"]);

const codec = createSnakeCodec({
  mergedIntoId: "merged_into_id",
  createdAt: "created_at",
  deletedAt: "deleted_at",
});

/** Schemas and codecs of one named entity, its name bounded at `nameMax` characters. */
export function createNamedEntityModel(nameMax: number) {
  const nameIsValid = (name: string): boolean => {
    const length = name.trim().length;
    return length >= 1 && length <= nameMax;
  };

  const schema = z.strictObject({
    id: z.uuid(),
    name: z.string(),
    note: z.string().nullable(),
    mergedIntoId: z.uuid().nullable(),
    createdAt: timestampSchema,
    deletedAt: timestampSchema.nullable(),
    fieldsUpdatedAt: z.record(z.string(), z.string()),
  });

  const wireShape = {
    id: z.uuid(),
    name: z.string().refine(nameIsValid, { message: `name length 1-${nameMax}` }),
    note: z.string().max(NAMED_ENTITY_NOTE_MAX).nullable(),
    merged_into_id: z.uuid().nullable(),
    created_at: timestampSchema,
    deleted_at: timestampSchema.nullable(),
    fields_updated_at: z.record(z.string(), z.string()),
    server_updated_at: timestampSchema.nullable().optional(),
  };

  const notMergedIntoItself = (
    wire: { id: string; merged_into_id: string | null },
    ctx: z.RefinementCtx,
  ): void => {
    if (wire.merged_into_id !== null && wire.merged_into_id === wire.id) {
      ctx.addIssue({ code: "custom", path: ["merged_into_id"], message: "merged into itself" });
    }
  };

  /** Push validation: strict, so a `user_id` key (or any unknown key) is refused. */
  const wireSchema = z.strictObject(wireShape).superRefine(notMergedIntoItself);
  /** Pull reading (019 R13, 022 R17): fields a later server adds are dropped, not refused. */
  const readSchema = z.object(wireShape).superRefine(notMergedIntoItself);

  type Wire = z.infer<typeof wireSchema>;

  return {
    nameMax,
    schema,
    wireSchema,

    /** Trimmed name with single spaces, 1–`nameMax` characters. */
    cleanName(raw: string): string {
      const name = displaySpelling(raw);
      if (name.length === 0) throw new PeoplePlacesError("name_required");
      if (name.length > nameMax) throw new PeoplePlacesError("name_too_long");
      return name;
    },

    toWire(entity: NamedEntity, serverUpdatedAt: string | null = null): Wire {
      return codec.toWire(entity, serverUpdatedAt) as Wire;
    },

    fromWire(wire: Wire): NamedEntity {
      const known = readSchema.parse(wire);
      const domain = codec.fromWire(known) as NamedEntity;
      return schema.parse({
        ...domain,
        fieldsUpdatedAt: knownFieldStamps(domain.fieldsUpdatedAt, KNOWN_FIELDS),
      });
    },

    merge(local: Wire, remote: Wire): Wire {
      return mergeLwwWire(local, remote, MERGED_FIELDS);
    },

    /** Cross-field rules of a stored row; the first broken one, or null. */
    validate(entity: NamedEntity): PeoplePlacesErrorCode | null {
      if (!nameIsValid(entity.name)) {
        return entity.name.trim() === "" ? "name_required" : "name_too_long";
      }
      if (entity.note !== null && entity.note.length > NAMED_ENTITY_NOTE_MAX) {
        return "note_too_long";
      }
      if (entity.mergedIntoId !== null && entity.mergedIntoId === entity.id) return "merge_self";
      return null;
    },
  };
}
