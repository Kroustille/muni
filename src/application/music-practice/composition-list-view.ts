import type { MusicComposition } from "@/domain/music-composition";
import {
  addedDay,
  compareTitlesFr,
  lastActivityDay,
  lastSessionDay,
} from "@/domain/music-practice/composition-rules";
import type { CompositionSessionView } from "@/domain/music-practice/composition-session";
import {
  compositionState,
  type CompositionStage,
  type LifeStatus,
} from "@/domain/music-practice/composition-stage";

/** The list's tabs (ui-routes § Compositions list); it always opens on « En cours ». */
export type CompositionTab = LifeStatus;
export const COMPOSITION_TABS: readonly CompositionTab[] = [
  "in_progress",
  "paused",
  "finished",
  "archived",
];

/** « En cours » groups, closest to release first; « Étape à choisir » (null) last. */
const GROUP_ORDER: readonly (CompositionStage | null)[] = [
  "released",
  "mastering",
  "mixing",
  "arrangement",
  "sound_design",
  "development",
  "idea",
  null,
];

export type CompositionRowMeta =
  | { kind: "lastSession"; day: string }
  | { kind: "added"; day: string | null }
  | { kind: "released"; date: string }
  | { kind: "finished"; date: string | null };

export type CompositionListRow = {
  composition: MusicComposition;
  stage: CompositionStage | null;
  status: LifeStatus;
  meta: CompositionRowMeta;
  running: boolean;
  pinned: boolean;
};

export type CompositionListView = {
  /** « En cours »: rows grouped by stage, empty groups left out. */
  groups: { stage: CompositionStage | null; rows: CompositionListRow[] }[];
  /** The other tabs: one flat list. */
  flat: CompositionListRow[];
  counts: Record<CompositionTab, number>;
  /** No live composition at all (the first-use empty state). */
  empty: boolean;
};

/** Lower case without accents, for the title search. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function compositionListView(input: {
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSessionView[];
  today: string;
  tab: CompositionTab;
  query: string;
}): CompositionListView {
  const live = input.compositions.filter((row) => row.deletedAt === null);
  const query = fold(input.query);

  const rows = live.map((composition) => {
    const own = input.sessions.filter(
      (session) => session.compositionId === composition.id && session.deletedAt === null,
    );
    const state = compositionState(composition, own.length > 0);
    const lastSession = lastSessionDay(composition, own);
    let meta: CompositionRowMeta;
    if (state.status === "finished" && state.stage === "released" && composition.releasedOn) {
      meta = { kind: "released", date: composition.releasedOn };
    } else if (state.status === "finished") {
      meta = { kind: "finished", date: composition.finishedAt };
    } else if (lastSession !== null) {
      meta = { kind: "lastSession", day: lastSession };
    } else {
      meta = { kind: "added", day: addedDay(composition) };
    }
    return {
      row: {
        composition,
        stage: state.stage,
        status: state.status,
        meta,
        running: own.some((s) => s.startedAt !== null && s.endedAt === null),
        pinned: composition.focusPinnedAt !== null,
      } satisfies CompositionListRow,
      activity: lastActivityDay(composition, own) ?? "",
    };
  });

  const counts = Object.fromEntries(COMPOSITION_TABS.map((tab) => [tab, 0])) as Record<
    CompositionTab,
    number
  >;
  for (const { row } of rows) counts[row.status] += 1;

  const shown = rows
    .filter(({ row }) => row.status === input.tab)
    .filter(({ row }) => query === "" || fold(row.composition.title).includes(query))
    .sort(
      (a, b) =>
        (a.activity !== b.activity ? (a.activity < b.activity ? 1 : -1) : 0) ||
        compareTitlesFr(a.row.composition.title, b.row.composition.title) ||
        (a.row.composition.id < b.row.composition.id ? -1 : 1),
    )
    .map(({ row }) => row);

  const groups =
    input.tab === "in_progress"
      ? GROUP_ORDER.map((stage) => ({
          stage,
          rows: shown.filter((row) => row.stage === stage),
        })).filter((group) => group.rows.length > 0)
      : [];

  return {
    groups,
    flat: input.tab === "in_progress" ? [] : shown,
    counts,
    empty: live.length === 0,
  };
}
