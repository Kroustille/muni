import type { Item, ItemStatus, ItemType } from "../../domain/item";
import type { ReadingGoal } from "../../domain/reading-goal";
import type { ReadingEvidence } from "../reading-days/reading-evidence";
import type { ReadingDayChange } from "./reading-days-repositories";
import type { RemoteRowStore } from "./remote-row-store";

export type ItemQuery = {
  type?: ItemType;
  status?: ItemStatus;
  includeDeleted?: boolean;
};

export type MetaValues = {
  deviceId: string;
  hlcState: string;
  userId: string;
  pullCursor: string;
  quotePullCursor: string;
  movieQuotePullCursor: string;
  fitnessPullCursor: string;
  cookbookPullCursor: string;
  musicPracticePullCursor: string;
  plantsGardenPullCursor: string;
  memoriesGrowthPullCursor: string;
  codeProjectsPullCursor: string;
  peoplePlacesPullCursor: string;
  fitnessCatalogVersion: number;
  readingGoals: ReadingGoal[];
  watchGoals: import("@/domain/watch-goal").WatchGoal[];
  /** 022 FR-007a: compositions released ahead on this device, celebrated on their day. */
  scheduledReleases: string[];
  /**
   * 023 sign-in mark: "1" from a sign-in until a session check answers (then ""), so the open
   * right after a sign-in waits for the server instead of showing the device's data. Not synced.
   */
  signInPending: "1" | "";
  readingDaysPullCursor: string;
  /** 026: ISO time of the first opening of reading days on this device; written once. */
  readingDaysFirstOpen: string;
  /** 026: ISO time of the account's first use of reading days, as the server answered. */
  readingDaysStart: string;
  /** 026: the status evidence this device held at that first opening, until it is kept. */
  readingDaysSnapshot: ReadingEvidence[];
  /** Rows missed before the 2026-12-22 cursor fix were asked for again (`missed-rows-repair.ts`). */
  missedRowsRepair: "done";
};

export type MetaKey = keyof MetaValues;

export interface MetaStore {
  get<K extends MetaKey>(key: K): Promise<MetaValues[K] | undefined>;
  /**
   * Writes one key. The sync groups run at once (023) and each reads, advances and writes two
   * keys: `hlcState` never moves back (the later clock is kept) and `deviceId` is written once.
   */
  set<K extends MetaKey>(key: K, value: MetaValues[K]): Promise<void>;
}

export type Unsubscribe = () => void;

export interface ItemRepository extends RemoteRowStore<Item> {
  get(id: string): Promise<Item | undefined>;
  /** `readingDays` (026) are applied, and queued, in the item's own transaction. */
  put(
    item: Item,
    options: { enqueue: boolean; readingDays?: readonly ReadingDayChange[] },
  ): Promise<void>;
  query(query?: ItemQuery): Promise<Item[]>;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
  /**
   * 025 release 1: whether stored row `id` holds a value a newer build wrote under a key this
   * build does not know (`holdsUnknownChanges` in the domain). The push leaves such a row queued
   * for that build. Stores that never hold one omit it.
   */
  holdsUnknownChanges?(id: string): Promise<boolean>;
  readonly meta: MetaStore;
  subscribe(listener: () => void): Unsubscribe;
}
