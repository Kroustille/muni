import type {
  MusicPracticeDjSetRepository,
  Unsubscribe,
} from "@/application/ports/music-practice-dj-set-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import { djSetSchema, validateDjSet, type DjSet, type DjSetStatus } from "@/domain/dj-set";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { createMusicPracticeHlc } from "./hlc";
import { createRowWrites, type RowWrite } from "./live-row-writes";

export type DjSetUseCasesDeps = {
  djSets: MusicPracticeDjSetRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type DjSetPatch = Partial<
  Pick<
    DjSet,
    | "title"
    | "status"
    | "performedAt"
    | "venue"
    | "durationMinutes"
    | "genreStyle"
    | "bpmRange"
    | "mood"
    | "notes"
    | "setlist"
    | "externalUrl"
  >
>;

export type DjSetUseCases = {
  listDjSets(): Promise<DjSet[]>;
  getDjSet(id: string): Promise<DjSet | undefined>;
  upsertDjSet(djSet: DjSet): Promise<DjSet>;
  deleteDjSet(id: string): Promise<DjSet>;
  createDjSet(input: { title: string; status?: DjSetStatus }): Promise<DjSet>;
  updateDjSet(id: string, patch: DjSetPatch): Promise<DjSet>;
  /**
   * Changes a live set as it is now, and returns the row it replaced (028). `change` may run twice
   * and must not await: a pure function. A day only goes with « Joué »: without it, it is left out.
   */
  editDjSet(id: string, change: (current: DjSet) => DjSetPatch): Promise<RowWrite<DjSet>>;
  markPerformed(id: string, performedAt?: string): Promise<DjSet>;
  cancelDjSet(id: string): Promise<DjSet>;
  restoreDjSet(id: string): Promise<DjSet>;
  transitionPlannedToPerformed(id: string, performedAt?: string): Promise<DjSet>;
  /** Calls `listener` after each change of the device's sets, a pull included. */
  subscribe(listener: () => void): Unsubscribe;
};

export function createDjSetUseCases(deps: DjSetUseCasesDeps): DjSetUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);

  const today = () => localCalendarDate(deps.now());

  function checked(djSet: DjSet): DjSet {
    const err = validateDjSet(djSet, today());
    if (err !== null) throw new Error(err);
    return djSetSchema.parse(djSet) as DjSet;
  }

  const rows = createRowWrites<DjSet>({
    store: deps.djSets,
    stamp: () => hlc.nextFieldStamp(),
    parse: checked,
    notFound: "dj set not found",
  });

  /** The day goes with the status: today when « Joué » comes without one, none otherwise. */
  function fieldsOf(current: DjSet, patch: DjSetPatch): DjSetPatch {
    const fields = patch.title === undefined ? patch : { ...patch, title: patch.title.trim() };
    if (patch.status === undefined) return fields;
    if (patch.status !== "performed") return { ...fields, performedAt: patch.performedAt ?? null };
    const day = current.status === "performed" ? current.performedAt : null;
    return { ...fields, performedAt: patch.performedAt ?? day ?? today() };
  }

  const updated = async (write: Promise<RowWrite<DjSet>>) => (await write).after;

  const useCases: DjSetUseCases = {
    listDjSets: () => deps.djSets.list(),
    getDjSet: (id) => deps.djSets.get(id),
    subscribe: (listener) => deps.djSets.subscribe(listener),

    async upsertDjSet(djSet) {
      checked(djSet);
      const stamp = await hlc.nextFieldStamp();
      const parsed = djSetSchema.parse({
        ...djSet,
        fieldsUpdatedAt: { ...djSet.fieldsUpdatedAt, title: stamp, status: stamp },
      }) as DjSet;
      return deps.djSets.upsert(parsed);
    },

    async createDjSet(input) {
      const stamp = await hlc.nextFieldStamp();
      const status = input.status ?? "planned";
      const performedAt = status === "performed" ? today() : null;
      const fieldsUpdatedAt: Record<string, string> = { title: stamp, status: stamp };
      if (performedAt !== null) fieldsUpdatedAt.performedAt = stamp;
      return deps.djSets.upsert(
        checked({
          id: deps.idGenerator.newId(),
          title: input.title.trim(),
          status,
          performedAt,
          venue: null,
          durationMinutes: null,
          genreStyle: null,
          bpmRange: null,
          mood: null,
          notes: null,
          setlist: [],
          externalUrl: null,
          deletedAt: null,
          fieldsUpdatedAt,
        }),
      );
    },

    updateDjSet: (id, patch) => updated(rows.edit(id, (current) => fieldsOf(current, patch))),

    editDjSet: (id, change) =>
      rows.edit(id, (current) => {
        const { performedAt, ...patch } = change(current);
        const played = (patch.status ?? current.status) === "performed";
        return fieldsOf(
          current,
          played && performedAt !== undefined ? { ...patch, performedAt } : patch,
        );
      }),

    // Callers detach the methods (the composition wraps each write), so no `this` here.
    markPerformed: (id, performedAt) =>
      useCases.updateDjSet(id, { status: "performed", performedAt: performedAt ?? today() }),

    cancelDjSet: (id) => useCases.updateDjSet(id, { status: "cancelled" }),

    transitionPlannedToPerformed: (id, performedAt) => useCases.markPerformed(id, performedAt),

    deleteDjSet(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      return updated(
        rows.write(id, (current) => (current.deletedAt === null ? { deletedAt } : {})),
      );
    },

    restoreDjSet: (id) => updated(rows.write(id, () => ({ deletedAt: null }))),
  };
  return useCases;
}
