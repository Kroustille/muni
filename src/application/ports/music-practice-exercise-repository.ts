import type { PracticeExercise } from "@/domain/practice-exercise";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticeExerciseRepository {
  get(id: string): Promise<PracticeExercise | undefined>;
  list(): Promise<PracticeExercise[]>;
  upsert(exercise: PracticeExercise, options?: { enqueue?: boolean }): Promise<PracticeExercise>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeExerciseRepository extends PushTransactions<ServerMusicPracticeExerciseRepository> {
  findByIds(userId: string, ids: string[]): Promise<PracticeExercise[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    exercise: PracticeExercise,
    serverTime?: string,
  ): Promise<PracticeExercise>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<PracticeExercise>[]>;
}
