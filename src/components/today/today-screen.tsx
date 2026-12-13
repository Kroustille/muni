"use client";

import { useEffect, useRef } from "react";

import { useDailySuggestions } from "@/components/home/use-daily-suggestions";
import { TodayProjectsBlock } from "@/components/code-projects/today-projects-block";
import { CaptureField } from "@/components/today/capture-field";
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
 * resurfaced idea (021), Une suggestion, Une citation, in that order; each block only shows when it has something to say.
 * A new account sees the welcome card instead. The celebration toast lives in the app shell.
 */
export function TodayScreen() {
  const greeting = useTodayGreeting();
  const snapshot = useToday(greeting?.dateKey ?? null);
  const suggestions = useDailySuggestions();
  const marked = useRef(false);

  const ready = snapshot !== null && !suggestions.loading;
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
            cards={snapshot.inProgress}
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
          <SuggestionCard state={suggestions} />
          <QuoteCard quote={snapshot.quote} />
        </>
      ) : null}
    </main>
  );
}
