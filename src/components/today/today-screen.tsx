"use client";

import { useEffect, useRef, useState } from "react";

import { keepShownOrder, type InProgressCard } from "@/application/today/in-progress";
import { selectGentleNudges, type GentleNudge } from "@/application/today/gentle-nudges";
import { useDailySuggestions } from "@/components/home/use-daily-suggestions";
import { TodayProjectsBlock } from "@/components/code-projects/today-projects-block";
import { CaptureField } from "@/components/today/capture-field";
import { CompositionStallCard } from "@/components/today/composition-stall-card";
import { SuggestionCard } from "@/components/today/suggestion-card";
import { IdeaResurfacingCard } from "@/components/today/idea-resurfacing-card";
import { InProgressSection } from "@/components/today/in-progress-section";
import { OnThisDaySlot } from "@/components/today/on-this-day-slot";
import { QuoteCard } from "@/components/today/quote-card";
import { TodayGreeting } from "@/components/today/today-greeting";
import { useToday } from "@/components/today/use-today";
import { useTodayGreeting } from "@/components/today/use-today-greeting";
import { WeekCard } from "@/components/today/week-card";
import { WelcomeCard } from "@/components/today/welcome-card";

/** Performance mark set once every block has had its first local read (SC-010 e2e). */
export const TODAY_READY_MARK = "muni:today-ready";

/**
 * Aujourd'hui (016 US7, FR-041): greeting, capture field, Ce jour-là, En cours, Ta semaine, the
 * resurfaced idea (021), the resting composition (022), Une suggestion, Une citation, in that order; each
 * block only shows when it has something to say, and at most two gentle nudges show (022 FR-069).
 * A new account sees the welcome card instead. The celebration toast lives in the app shell.
 */
export function TodayScreen() {
  const greeting = useTodayGreeting();
  const snapshot = useToday(greeting?.dateKey ?? null);
  const suggestions = useDailySuggestions();
  const inProgress = useShownOrder(snapshot?.inProgress, snapshot?.greeting.dateKey ?? null);
  const marked = useRef(false);

  const ready = snapshot !== null && !suggestions.loading;
  const nudges = new Set<GentleNudge>(
    selectGentleNudges(
      new Set<GentleNudge>([
        ...(snapshot?.resurfacedIdea ? (["idea_resurfacing"] as const) : []),
        ...(snapshot?.compositionStallToday ? (["composition_stall"] as const) : []),
        ...(hasSuggestion(suggestions) ? (["suggestion"] as const) : []),
      ]),
    ),
  );
  useEffect(() => {
    if (!ready || marked.current) return;
    marked.current = true;
    performance.mark(TODAY_READY_MARK);
  }, [ready]);

  return (
    // `data-today-ready` mirrors the mark for tests that fake the clock (and `performance` with it).
    <main
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 md:pt-8"
      data-today-ready={ready ? "" : undefined}
    >
      <TodayGreeting greeting={greeting} />
      <CaptureField />
      {snapshot?.newAccount ? <WelcomeCard /> : null}
      <OnThisDaySlot />
      {ready ? (
        // Blocks wait for the first local reads together, so none pushes another down later.
        <>
          <InProgressSection
            cards={inProgress}
            workout={snapshot.workout}
            compositionFocus={snapshot.compositionFocus}
            today={snapshot.greeting.dateKey}
          />
          <TodayProjectsBlock projects={snapshot.projects} today={snapshot.greeting.dateKey} />
          <WeekCard week={snapshot.week} />
          {/* 021 US3: « Il y a un mois, tu as noté… », right after « Ta semaine ». */}
          <IdeaResurfacingCard
            key={snapshot.resurfacedIdea?.item.id ?? "none"}
            idea={snapshot.resurfacedIdea}
          />
          {/* 022 US5: a resting composition, before the suggestion. */}
          <CompositionStallCard
            key={snapshot.compositionStall?.compositionId ?? "none"}
            card={snapshot.compositionStall}
            today={snapshot.greeting.dateKey}
          />
          {nudges.has("suggestion") ? <SuggestionCard state={suggestions} /> : null}
          <QuoteCard quote={snapshot.quote} />
        </>
      ) : null}
    </main>
  );
}

const NO_CARDS: readonly InProgressCard[] = [];

/**
 * The « En cours » tiles in the order this opening of the screen first showed them, so none moves
 * under the finger that marks it (026 FR-010). The next opening, or the next day, takes the new
 * order.
 */
function useShownOrder(
  latest: readonly InProgressCard[] = NO_CARDS,
  day: string | null,
): readonly InProgressCard[] {
  const [shown, setShown] = useState<{ day: string | null; ids: readonly string[] }>({
    day: null,
    ids: [],
  });
  const cards = keepShownOrder(shown.day === day ? shown.ids : [], latest);
  const ids = cards.map((card) => card.item.id);
  if (shown.day !== day || ids.join() !== shown.ids.join()) setShown({ day, ids });
  return cards;
}

/** The suggestion block would render (contracts § Gentle-nudge cap: a non-empty daily list). */
function hasSuggestion(state: ReturnType<typeof useDailySuggestions>): boolean {
  const { viewModel } = state;
  return viewModel !== null && !viewModel.hidden && viewModel.visibleSlots.length > 0;
}
