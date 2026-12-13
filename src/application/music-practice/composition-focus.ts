import type { MusicComposition } from "@/domain/music-composition";
import { lastSessionDay, pickFocusComposition } from "@/domain/music-practice/composition-rules";
import {
  liveSessionViews,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { compositionState, type CompositionStage } from "@/domain/music-practice/composition-stage";

/** What Aujourd'hui reads for compositions (022 US3, US5): every stored row, deleted included. */
export type CompositionTodaySource = {
  listCompositions(): Promise<MusicComposition[]>;
  listSessions(): Promise<CompositionSession[]>;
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

/** The focus composition (contracts/focus-and-stall-rules.md § Focus rule) as a tile, or null. */
export async function compositionFocusCard(input: {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSession[];
}): Promise<CompositionFocusCard | null> {
  const views = await liveSessionViews(input.compositions, input.sessions);
  const decision = pickFocusComposition({
    today: input.today,
    compositions: input.compositions,
    sessions: views,
  });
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
