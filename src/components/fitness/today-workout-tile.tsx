"use client";

import Link from "next/link";
import type { InProgressWorkoutCard } from "@/application/today/in-progress";
import { FEATURE_VISUAL } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { useStartWorkout } from "./busy-sheet";

const SPORT = FEATURE_VISUAL.fitness;

/**
 * Aujourd'hui › En cours, the Sport tile (019 FR-064): the séance in progress with **Reprendre**,
 * or the one planned today with **Commencer**. Quiet buttons: the screen's primary action is
 * the capture field.
 */
export function TodayWorkoutTile({ card }: { card: InProgressWorkoutCard }) {
  const { start, sheet } = useStartWorkout();
  const Icon = SPORT.icon;
  return (
    <div
      data-testid="today-in-progress-workout"
      className="flex items-center gap-2.5 rounded-card border border-trait bg-carte p-2.5"
    >
      <span
        aria-hidden
        className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: SPORT.accentSoft, color: SPORT.accentColor }}
      >
        <Icon className="size-5" strokeWidth={1.8} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm leading-tight font-semibold text-encre">
          {card.title}
        </span>
        <span className="truncate text-xs text-sourdine">
          {card.status === "live"
            ? t("today.inProgress.workoutLive")
            : t("today.inProgress.workoutPlanned")}
        </span>
      </span>
      {card.status === "live" ? (
        <Link
          href={`/fitness/workout/${card.workoutId}`}
          className={buttonClasses({ variant: "quiet", size: "sm", className: "shrink-0" })}
          data-testid="today-workout-resume"
        >
          {t("fitness.home.resume.action")}
        </Link>
      ) : (
        <Button
          variant="quiet"
          size="sm"
          className="shrink-0"
          data-testid="today-workout-start"
          onClick={() =>
            void start((uc) => uc.startWorkoutFromTemplate(card.template, card.scheduled))
          }
        >
          {t("fitness.action.start")}
        </Button>
      )}
      {sheet}
    </div>
  );
}
