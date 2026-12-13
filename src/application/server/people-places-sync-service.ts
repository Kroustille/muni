import type {
  PeoplePlacesPayload,
  PeoplePlacesPullResult,
  PeoplePlacesServerRepository,
} from "@/application/ports/people-places-repositories";
import { mergePerson, personWireSchema, type PersonWire } from "@/domain/person";
import { mergePlace, placeWireSchema, type PlaceWire } from "@/domain/place";
import { pullCursor } from "./pull-cursor";
import { SyncAuthError } from "./sync-service";
import { createServerStamps, resolveRow, validateRows } from "./synced-rows";

/**
 * Server side of `/api/sync/people-places/*` (017, contracts/people-places-sync-api.md). Every
 * row is checked before anything is written: one bad row rejects the batch and writes nothing.
 * Merge pointers are not cross-checked: the survivor may arrive later (015 R9).
 */
export type PeoplePlacesSyncService = {
  push(userId: string, body: Partial<PeoplePlacesPayload>): Promise<PeoplePlacesPayload>;
  pull(userId: string, since: string | null, limit: number): Promise<PeoplePlacesPullResult>;
};

/** Shape checks of a push body (synchronous; the route runs them before the service). */
export function validatePushPeoplePlaces(body: {
  persons?: unknown[];
  places?: unknown[];
}): PeoplePlacesPayload {
  return {
    persons: validateRows(body.persons ?? [], "person", personWireSchema),
    places: validateRows(body.places ?? [], "place", placeWireSchema),
  };
}

export function createPeoplePlacesSyncService(deps: {
  repository: PeoplePlacesServerRepository;
  now?: () => Date;
}): PeoplePlacesSyncService {
  const nextStamp = createServerStamps(deps.now ?? (() => new Date()));

  return {
    async push(userId, body) {
      if (!userId) throw new SyncAuthError();
      const { persons, places } = validatePushPeoplePlaces(body);

      return deps.repository.transaction(async (tx) => {
        const storedPersons = new Map(
          (
            await tx.findPersons(
              userId,
              persons.map((row) => row.id),
            )
          ).map((row) => [row.id, row]),
        );
        const storedPlaces = new Map(
          (
            await tx.findPlaces(
              userId,
              places.map((row) => row.id),
            )
          ).map((row) => [row.id, row]),
        );
        const savedPersons: PersonWire[] = [];
        for (const row of persons) {
          const resolved = resolveRow(row, storedPersons.get(row.id), mergePerson, nextStamp);
          savedPersons.push(await tx.upsertPerson(userId, resolved));
        }
        const savedPlaces: PlaceWire[] = [];
        for (const row of places) {
          const resolved = resolveRow(row, storedPlaces.get(row.id), mergePlace, nextStamp);
          savedPlaces.push(await tx.upsertPlace(userId, resolved));
        }
        return { persons: savedPersons, places: savedPlaces };
      });
    },

    async pull(userId, since, limit) {
      if (!userId) throw new SyncAuthError();
      const sinceDate = since === null ? null : new Date(since);
      const [persons, places] = await Promise.all([
        deps.repository.pullPersonsSince(userId, sinceDate, limit),
        deps.repository.pullPlacesSince(userId, sinceDate, limit),
      ]);
      return { persons, places, ...pullCursor([persons, places], limit, since) };
    },
  };
}
