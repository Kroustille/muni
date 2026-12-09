"use client";

import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { useState } from "react";

import type { GoalListEntry } from "@/application/memories-growth/goal-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { HubEmptyState, HubPage } from "@/components/memories/hub-page";
import { buttonClasses, iconButtonClasses } from "@/components/ui/button-styles";
import { t, tPlural, type MessageKey } from "@/i18n";
import { GoalCard } from "./goal-card";
import { useLiveGoals } from "./goal-live";

const NEW_GOAL_HREF = "/progression/objectifs/nouveau";

/** « Nouvel objectif »: quiet icon on phones (the + tile stays the primary), secondary from md. */
function NewGoalLink() {
  return (
    <>
      <span className="md:hidden">
        <Link
          href={NEW_GOAL_HREF}
          aria-label={t("progression.goals.new")}
          className={iconButtonClasses({})}
          data-testid="goal-new"
        >
          <Plus className="size-6" strokeWidth={1.75} aria-hidden />
        </Link>
      </span>
      <span className="hidden md:block">
        <Link
          href={NEW_GOAL_HREF}
          className={buttonClasses({ variant: "secondary" })}
          data-testid="goal-new"
        >
          <Plus className="size-5" strokeWidth={1.75} aria-hidden />
          {t("progression.goals.new")}
        </Link>
      </span>
    </>
  );
}

function GoalSection({
  titleKey,
  testId,
  entries,
  today,
}: {
  titleKey: MessageKey;
  testId: string;
  entries: readonly GoalListEntry[];
  today: string;
}) {
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby={testId} className="flex flex-col gap-3" data-testid={testId}>
      <h2 id={`${testId}`} className="surtitre text-sourdine">
        {t(titleKey)}
      </h2>
      <ul className="flex flex-col gap-3">
        {entries.map((entry) => (
          <li key={entry.goal.id}>
            <GoalCard entry={entry} today={today} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Objectifs tab (`/progression`, 015 T1544): goals in progress (with the 002/003 annual goals
 * and their « Objectif annuel » badge), those reached this year, periods that are over (told
 * neutrally), then archived goals collapsed.
 */
export function GoalList() {
  const [today] = useState(() => souvenirCalendarDay());
  const [archivedOpen, setArchivedOpen] = useState(false);
  const overview = useLiveGoals((useCases) => useCases.listGoals(), []);

  return (
    <HubPage titleKey="progression.title" tabs={SOUVENIRS_TABS} action={<NewGoalLink />}>
      {overview === undefined ? (
        <div aria-busy="true" className="min-h-40" />
      ) : (
        <div className="flex flex-col gap-6">
          {overview.active.length + overview.completed.length + overview.ended.length === 0 ? (
            <HubEmptyState messageKey="progression.goals.empty" testId="progression-goals-empty">
              <Link
                href={NEW_GOAL_HREF}
                className={buttonClasses({ variant: "secondary" })}
                data-testid="goal-new-empty"
              >
                {t("progression.goals.new")}
              </Link>
            </HubEmptyState>
          ) : (
            <>
              <GoalSection
                titleKey="progression.goals.section.active"
                testId="goal-section-active"
                entries={overview.active}
                today={today}
              />
              <GoalSection
                titleKey="progression.goals.section.completed"
                testId="goal-section-completed"
                entries={overview.completed}
                today={today}
              />
              <GoalSection
                titleKey="progression.goals.section.ended"
                testId="goal-section-ended"
                entries={overview.ended}
                today={today}
              />
            </>
          )}
          {overview.archived.length > 0 ? (
            <section className="flex flex-col gap-3" data-testid="goal-section-archived">
              <button
                type="button"
                aria-expanded={archivedOpen}
                aria-controls="goal-archived-list"
                onClick={() => setArchivedOpen(!archivedOpen)}
                className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-sourdine hover:bg-carte hover:text-encre"
                data-testid="goal-archived-toggle"
              >
                <ChevronDown
                  aria-hidden
                  className={`size-4 transition-transform duration-150 ${archivedOpen ? "rotate-180" : ""}`}
                  strokeWidth={2}
                />
                {tPlural("progression.goals.section.archived", overview.archived.length)}
              </button>
              <ul id="goal-archived-list" hidden={!archivedOpen} className="flex flex-col gap-3">
                {archivedOpen
                  ? overview.archived.map((entry) => (
                      <li key={entry.goal.id}>
                        <GoalCard entry={entry} today={today} />
                      </li>
                    ))
                  : null}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </HubPage>
  );
}
