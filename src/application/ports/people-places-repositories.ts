import type { Person, PersonWire } from "@/domain/person";
import type { Place, PlaceWire } from "@/domain/place";
import type { SyncedLocalStore } from "./memories-growth-repositories";
import type { RemoteRowStore } from "./remote-row-store";
import type { PushTransactions } from "./push-transactions";

export type { Unsubscribe } from "./memories-growth-repositories";

/** Local (IndexedDB) people, with their outbox (017). */
export type PersonStore = SyncedLocalStore<Person>;
/** Local (IndexedDB) places, with their outbox (017). */
export type PlaceStore = SyncedLocalStore<Place>;

export type PeoplePlacesLocalStores = {
  persons: PersonStore;
  places: PlaceStore;
};

/** The local stores as the sync engine needs them: each also resolves server rows. */
export type PeoplePlacesSyncStores = {
  persons: PersonStore & RemoteRowStore<Person>;
  places: PlaceStore & RemoteRowStore<Place>;
};

/** One server transaction over both tables; reads lock their rows (FOR UPDATE). */
export interface PeoplePlacesServerTransaction {
  findPersons(userId: string, ids: string[]): Promise<PersonWire[]>;
  findPlaces(userId: string, ids: string[]): Promise<PlaceWire[]>;
  /** `wire.server_updated_at` is persisted. */
  upsertPerson(userId: string, wire: PersonWire): Promise<PersonWire>;
  upsertPlace(userId: string, wire: PlaceWire): Promise<PlaceWire>;
}

/** Server (Postgres) side of `/api/sync/people-places/*`; every call is scoped to `userId`. */
export interface PeoplePlacesServerRepository extends PushTransactions<PeoplePlacesServerTransaction> {
  pullPersonsSince(userId: string, since: Date | null, limit: number): Promise<PersonWire[]>;
  pullPlacesSince(userId: string, since: Date | null, limit: number): Promise<PlaceWire[]>;
}

export type PeoplePlacesPayload = {
  persons: PersonWire[];
  places: PlaceWire[];
};

export type PeoplePlacesPullResult = PeoplePlacesPayload & { cursor: string; hasMore: boolean };

export type PeoplePlacesRemoteStore = {
  push(body: PeoplePlacesPayload): Promise<PeoplePlacesPayload>;
  pull(since: string | null, limit: number): Promise<PeoplePlacesPullResult>;
};
