import type { LearningPiece } from "@/domain/learning-piece";
import type { SyncedLocalStore } from "./memories-growth-repositories";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticeLearningPieceRepository {
  get(id: string): Promise<LearningPiece | undefined>;
  list(): Promise<LearningPiece[]>;
  upsert(piece: LearningPiece, options?: { enqueue?: boolean }): Promise<LearningPiece>;
  /** As `SyncedLocalStore.update`: read and written in one transaction, the outbox included. */
  update: SyncedLocalStore<LearningPiece>["update"];
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeLearningPieceRepository extends PushTransactions<ServerMusicPracticeLearningPieceRepository> {
  findByIds(userId: string, ids: string[]): Promise<LearningPiece[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, piece: LearningPiece, serverTime?: string): Promise<LearningPiece>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<LearningPiece>[]>;
}
