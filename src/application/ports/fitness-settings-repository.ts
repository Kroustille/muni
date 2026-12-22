import type { FitnessUserSettings } from "@/domain/fitness/workout-log";
import type { ServerStamped } from "./fitness-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface FitnessSettingsRepository {
  get(): Promise<FitnessUserSettings | undefined>;
  upsert(
    settings: FitnessUserSettings,
    options?: { enqueue?: boolean },
  ): Promise<FitnessUserSettings>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerFitnessSettingsRepository extends PushTransactions<ServerFitnessSettingsRepository> {
  findByIds(userId: string, ids: string[]): Promise<FitnessUserSettings[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    settings: FitnessUserSettings,
    serverTime?: string,
  ): Promise<FitnessUserSettings>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<FitnessUserSettings>[]>;
}

export interface FitnessExerciseCatalogStore {
  getVersion(): Promise<number | undefined>;
  setVersion(version: number): Promise<void>;
  list(): Promise<import("@/domain/fitness/catalog").StoredCatalogExercise[]>;
  upsertMany(entries: import("@/domain/fitness/catalog").StoredCatalogExercise[]): Promise<void>;
  getById(
    id: string,
  ): Promise<import("@/domain/fitness/catalog").StoredCatalogExercise | undefined>;
}
