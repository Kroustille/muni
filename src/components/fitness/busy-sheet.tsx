"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { getFitnessWorkoutUseCases } from "@/composition/client";
import type { FitnessWorkoutUseCases } from "@/application/fitness/workout";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";
import { fillMessage, formatClockTime } from "./fitness-format";

type Begin = (uc: FitnessWorkoutUseCases) => Promise<FitnessWorkoutLog>;

/**
 * Starts a workout, or, while another is in progress, opens « Une séance est en cours »
 * (FR-062): **Reprendre**, or **Supprimer et commencer** (undo brings the first one back).
 */
export function useStartWorkout() {
  const router = useRouter();
  const { showUndo } = useUndoDelete();
  const [pending, setPending] = useState<{ current: FitnessWorkoutLog; begin: Begin } | null>(null);

  const start = useCallback(
    async (begin: Begin) => {
      const uc = await getFitnessWorkoutUseCases();
      const workouts = await uc.listWorkouts();
      const current = workouts.find(
        (log) => log.status === "in_progress" && log.deletedAt === null,
      );
      if (current !== undefined) {
        setPending({ current, begin });
        return;
      }
      const log = await begin(uc);
      router.push(`/fitness/workout/${log.id}`);
    },
    [router],
  );

  const replace = async () => {
    if (pending === null) return;
    const { current, begin } = pending;
    setPending(null);
    const uc = await getFitnessWorkoutUseCases();
    await uc.deleteWorkout(current.id);
    const log = await begin(uc);
    router.push(`/fitness/workout/${log.id}`);
    showUndo({
      message: t("fitness.workout.deleted"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        await uc.deleteWorkout(log.id);
        await uc.restoreWorkout(current.id);
        router.push(`/fitness/workout/${current.id}`);
      },
    });
  };

  const sheet = (
    <Sheet
      open={pending !== null}
      onClose={() => setPending(null)}
      title={t("fitness.busy.title")}
      testId="fitness-busy-sheet"
      footer={
        <div className="flex flex-col gap-2">
          <Button
            fullWidth
            data-testid="fitness-busy-resume"
            onClick={() => {
              const id = pending?.current.id;
              setPending(null);
              if (id !== undefined) router.push(`/fitness/workout/${id}`);
            }}
          >
            {t("fitness.busy.resume")}
          </Button>
          <Button
            variant="quiet"
            fullWidth
            data-testid="fitness-busy-replace"
            onClick={() => void replace()}
          >
            {t("fitness.busy.deleteAndStart")}
          </Button>
        </div>
      }
    >
      <p className="pb-2 text-encre">
        {pending === null
          ? null
          : fillMessage(t("fitness.busy.body"), {
              title: pending.current.title,
              time: formatClockTime(pending.current.startedAt),
            })}
      </p>
    </Sheet>
  );

  return { start, sheet };
}
