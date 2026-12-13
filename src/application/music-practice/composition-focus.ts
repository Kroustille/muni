import type { MusicComposition } from "@/domain/music-composition";
import {
  addedDay,
  lastSessionDay,
  pickFocusComposition,
  pickStallReminder,
} from "@/domain/music-practice/composition-rules";
import {
  liveSessionViews,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import { compositionState, type CompositionStage } from "@/domain/music-practice/composition-stage";

/** What Aujourd'hui reads for compositions (022 US3, US5): every stored row, deleted included. */
export type CompositionTodaySource = {
  listCompositions(): Promise<MusicComposition[]>;
  listSessions(): Promise<CompositionSession[]>;
  /** Writes today on the composition the stall card names (one field, synced). */
  claimStallReminder?(compositionId: string, day: string): Promise<unknown>;
};

/** « Une composition au repos » (ui-routes § Stall card). */
export type CompositionStallCard = {
  compositionId: string;
  title: string;
  stage: CompositionStage | null;
  lastSessionDay: string | null;
  /** « ajoutée {quand} » when no session is known. */
  addedDay: string | null;
  nextObjective: string | null;
};

export type CompositionTodayCards = {
  focus: CompositionFocusCard | null;
  stall: CompositionStallCard | null;
  /** The stall card is new today: write `stallRemindedOn` (rule S6). */
  claim: boolean;
  /** Today had a stall card, shown or already answered: it keeps its nudge slot (FR-069). */
  stallToday: boolean;
};

/** The focus tile of « En cours » (ui-routes § Focus tile). */
export type CompositionFocusCard = {
  compositionId: string;
  title: string;
  stage: CompositionStage | null;
  pinned: boolean;
  nextObjective: string | null;
  /** « Dernière séance … », when no next objective is set. */
  lastSessionDay: string | null;
  running: { sessionId: string; startedAt: string; objective: string | null } | null;
};

type TodayInput = {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSession[];
};

/** The focus composition (contracts/focus-and-stall-rules.md § Focus rule) as a tile, or null. */
export async function compositionFocusCard(
  input: TodayInput,
): Promise<CompositionFocusCard | null> {
  return (await compositionTodayCards(input)).focus;
}

/**
 * Aujourd'hui's two composition blocks from one reading of the rows: the focus tile (US3) and
 * the stall card (US5), which never names the focus.
 */
export async function compositionTodayCards(input: TodayInput): Promise<CompositionTodayCards> {
  const views = await liveSessionViews(input.compositions, input.sessions);
  const decision = pickFocusComposition({
    today: input.today,
    compositions: input.compositions,
    sessions: views,
  });
  const focusId = decision.kind === "none" ? null : decision.compositionId;
  const stall = pickStallReminder({
    today: input.today,
    compositions: input.compositions,
    sessions: views,
    focusCompositionId: focusId,
  });
  const ownOf = (id: string) => views.filter((session) => session.compositionId === id);
  const stalled =
    stall.kind === "show"
      ? input.compositions.find((row) => row.id === stall.compositionId)
      : undefined;
  return {
    focus: focusCard(input, decision, views),
    stall:
      stalled === undefined
        ? null
        : {
            compositionId: stalled.id,
            title: stalled.title,
            stage: compositionState(stalled, ownOf(stalled.id).length > 0).stage,
            lastSessionDay: lastSessionDay(stalled, ownOf(stalled.id)),
            addedDay: addedDay(stalled),
            nextObjective: stalled.nextObjective,
          },
    claim: stall.kind === "show" && stall.claim,
    stallToday: stall.kind === "show" || stall.reason === "answered",
  };
}

function focusCard(
  input: TodayInput,
  decision: ReturnType<typeof pickFocusComposition>,
  views: readonly CompositionSessionView[],
): CompositionFocusCard | null {
  if (decision.kind === "none") return null;
  const composition = input.compositions.find((row) => row.id === decision.compositionId);
  if (composition === undefined) return null;
  const own = views.filter((session) => session.compositionId === composition.id);
  const running =
    decision.kind === "running"
      ? input.sessions.find((session) => session.id === decision.sessionId)
      : undefined;
  return {
    compositionId: composition.id,
    title: composition.title,
    stage: compositionState(composition, own.length > 0).stage,
    pinned: composition.focusPinnedAt !== null,
    nextObjective: composition.nextObjective,
    lastSessionDay: lastSessionDay(composition, own),
    running:
      running === undefined || running.startedAt === null
        ? null
        : { sessionId: running.id, startedAt: running.startedAt, objective: running.objective },
  };
}
