import type {
  PeoplePlacesRemoteStore,
  PeoplePlacesServerRepository,
} from "@/application/ports/people-places-repositories";
import { createPeoplePlacesSyncService } from "@/application/server/people-places-sync-service";
import type { PersonWire } from "@/domain/person";
import type { PlaceWire } from "@/domain/place";

/** In-memory twin of the Postgres 017 repository (rows keyed `${userId}:${id}`). */
export function inMemoryPeoplePlacesRepository(): PeoplePlacesServerRepository & {
  persons: Map<string, PersonWire>;
  places: Map<string, PlaceWire>;
} {
  const persons = new Map<string, PersonWire>();
  const places = new Map<string, PlaceWire>();
  const key = (userId: string, id: string) => `${userId}:${id}`;
  const page = <W extends { id: string; server_updated_at?: string | null }>(
    rows: Map<string, W>,
    userId: string,
    since: Date | null,
    limit: number,
  ) =>
    [...rows.entries()]
      .filter(([k]) => k.startsWith(`${userId}:`))
      .map(([, row]) => row)
      .filter((row) => since === null || new Date(row.server_updated_at!) > since)
      .sort(
        (a, b) =>
          a.server_updated_at!.localeCompare(b.server_updated_at!) || a.id.localeCompare(b.id),
      )
      .slice(0, limit)
      .map((row) => structuredClone(row));

  return {
    persons,
    places,
    // One process, writes applied at once: no push is ever half way.
    settled: async () => undefined,
    async transaction(_userId, fn) {
      return fn({
        findPersons: async (userId, ids) =>
          ids.flatMap((id) => persons.get(key(userId, id)) ?? []).map((r) => structuredClone(r)),
        findPlaces: async (userId, ids) =>
          ids.flatMap((id) => places.get(key(userId, id)) ?? []).map((r) => structuredClone(r)),
        upsertPerson: async (userId, wire) => {
          persons.set(key(userId, wire.id), structuredClone(wire));
          return wire;
        },
        upsertPlace: async (userId, wire) => {
          places.set(key(userId, wire.id), structuredClone(wire));
          return wire;
        },
      });
    },
    pullPersonsSince: async (userId, since, limit) => page(persons, userId, since, limit),
    pullPlacesSince: async (userId, since, limit) => page(places, userId, since, limit),
  };
}

/** A remote store that talks to the real sync service over the in-memory repository. */
export function inMemoryPeoplePlacesRemote(
  userId = "u1",
  repository = inMemoryPeoplePlacesRepository(),
): PeoplePlacesRemoteStore & { repository: ReturnType<typeof inMemoryPeoplePlacesRepository> } {
  const service = createPeoplePlacesSyncService({ repository });
  return {
    repository,
    push: async (body) => service.push(userId, structuredClone(body)),
    pull: (since, limit) => service.pull(userId, since, limit),
  };
}
