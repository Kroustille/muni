import type {
  MusicPracticeLearningPieceRepository,
  Unsubscribe,
} from "@/application/ports/music-practice-learning-piece-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  learningPieceSchema,
  validateLearningPiece,
  type LearningPiece,
  type LearningPieceStatus,
} from "@/domain/learning-piece";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { createMusicPracticeHlc } from "./hlc";
import { createRowWrites, type RowWrite } from "./live-row-writes";

export type LearningPieceUseCasesDeps = {
  learningPieces: MusicPracticeLearningPieceRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type LearningPiecePatch = Partial<
  Pick<LearningPiece, "title" | "instrumentId" | "status" | "linkedTrackId" | "startedAt" | "notes">
>;

export type LearningPieceUseCases = {
  listLearningPieces(): Promise<LearningPiece[]>;
  getLearningPiece(id: string): Promise<LearningPiece | undefined>;
  upsertLearningPiece(piece: LearningPiece): Promise<LearningPiece>;
  deleteLearningPiece(id: string): Promise<LearningPiece>;
  createPiece(input: { title: string; instrumentId?: string | null }): Promise<LearningPiece>;
  updatePiece(id: string, patch: LearningPiecePatch): Promise<LearningPiece>;
  /**
   * Changes a live piece as it is now, and returns the row it replaced (028). `change` may run
   * twice and must not await: a pure function.
   */
  editPiece(
    id: string,
    change: (current: LearningPiece) => LearningPiecePatch,
  ): Promise<RowWrite<LearningPiece>>;
  restoreLearningPiece(id: string): Promise<LearningPiece>;
  /** Calls `listener` after each change of the device's pieces, a pull included. */
  subscribe(listener: () => void): Unsubscribe;
};

export function createLearningPieceUseCases(
  deps: LearningPieceUseCasesDeps,
): LearningPieceUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);

  function checked(piece: LearningPiece): LearningPiece {
    const err = validateLearningPiece(piece, localCalendarDate(deps.now()));
    if (err !== null) throw new Error(err);
    return learningPieceSchema.parse(piece) as LearningPiece;
  }

  const rows = createRowWrites<LearningPiece>({
    store: deps.learningPieces,
    stamp: () => hlc.nextFieldStamp(),
    parse: checked,
    notFound: "learning piece not found",
  });
  const fieldsOf = (patch: LearningPiecePatch): LearningPiecePatch =>
    patch.title === undefined ? patch : { ...patch, title: patch.title.trim() };
  const updated = async (write: Promise<RowWrite<LearningPiece>>) => (await write).after;

  return {
    listLearningPieces: () => deps.learningPieces.list(),
    getLearningPiece: (id) => deps.learningPieces.get(id),
    subscribe: (listener) => deps.learningPieces.subscribe(listener),

    async createPiece(input) {
      const stamp = await hlc.nextFieldStamp();
      return deps.learningPieces.upsert(
        checked({
          id: deps.idGenerator.newId(),
          title: input.title.trim(),
          instrumentId: input.instrumentId ?? null,
          status: "learning" satisfies LearningPieceStatus,
          linkedTrackId: null,
          startedAt: null,
          lastPracticedAt: null,
          notes: null,
          deletedAt: null,
          fieldsUpdatedAt: { title: stamp, status: stamp },
        }),
      );
    },

    updatePiece: (id, patch) => updated(rows.edit(id, () => fieldsOf(patch))),

    editPiece: (id, change) => rows.edit(id, (current) => fieldsOf(change(current))),

    async upsertLearningPiece(piece) {
      checked(piece);
      const stamp = await hlc.nextFieldStamp();
      return deps.learningPieces.upsert(
        learningPieceSchema.parse({
          ...piece,
          fieldsUpdatedAt: { ...piece.fieldsUpdatedAt, title: stamp, status: stamp },
        }) as LearningPiece,
      );
    },

    deleteLearningPiece(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      return updated(
        rows.write(id, (current) => (current.deletedAt === null ? { deletedAt } : {})),
      );
    },

    restoreLearningPiece: (id) => updated(rows.write(id, () => ({ deletedAt: null }))),
  };
}
