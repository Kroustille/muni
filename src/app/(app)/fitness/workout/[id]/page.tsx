"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { WorkoutLogEditor } from "@/components/fitness/workout-log-editor";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { getFitnessWorkoutUseCases } from "@/composition/client";
import { createLatestValueSaver } from "@/application/fitness/latest-value-saver";
import { personalRecordExerciseIds } from "@/domain/fitness/progression";
import type { FitnessWorkoutLog, LoggedExercise } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";

export default function FitnessWorkoutPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [workout, setWorkout] = useState<FitnessWorkoutLog | undefined>();
  const [allLogs, setAllLogs] = useState<FitnessWorkoutLog[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    void getFitnessWorkoutUseCases().then(async (uc) => {
      const log = await uc.getWorkout(params.id);
      const logs = await uc.listWorkouts();
      setWorkout(log);
      setAllLogs(logs);
    });
  }, [params.id]);

  // One write at a time, the latest sets last; a failed write says so and can be retried.
  const setsSaver = useMemo(
    () =>
      createLatestValueSaver<LoggedExercise[]>({
        save: async (loggedExercises) => {
          const uc = await getFitnessWorkoutUseCases();
          await uc.updateLoggedExercises(params.id, loggedExercises);
        },
        onError: (error) => {
          console.error("Sport: sets not saved", error);
          setSaveFailed(true);
        },
        onSaved: () => setSaveFailed(false),
      }),
    [params.id],
  );
  const recoverySaver = useMemo(
    () =>
      createLatestValueSaver<FitnessWorkoutLog["recovery"]>({
        save: async (recovery) => {
          const uc = await getFitnessWorkoutUseCases();
          await uc.updateRecovery(params.id, recovery);
        },
        onError: (error) => {
          console.error("Sport: recovery not saved", error);
          setSaveFailed(true);
        },
        onSaved: () => setSaveFailed(false),
      }),
    [params.id],
  );

  const prIds = useMemo(
    () => (workout === undefined ? new Set<string>() : personalRecordExerciseIds(workout, allLogs)),
    [workout, allLogs],
  );

  if (workout === undefined) return null;

  return (
    <div className="mx-auto max-w-lg p-4">
      <WorkoutLogEditor
        key={workout.id}
        workout={workout}
        prExerciseIds={prIds}
        onUpdate={(loggedExercises) => {
          setWorkout((prev) => (prev === undefined ? prev : { ...prev, loggedExercises }));
          void setsSaver.save(loggedExercises);
        }}
        onComplete={async () => {
          const uc = await getFitnessWorkoutUseCases();
          const updated = await uc.completeWorkout(workout.id);
          setWorkout(updated);
        }}
        onAbandon={async () => {
          const uc = await getFitnessWorkoutUseCases();
          await uc.abandonWorkout(workout.id);
          router.push("/fitness");
        }}
        onRecovery={(recovery) => {
          setWorkout((prev) => (prev === undefined ? prev : { ...prev, recovery }));
          void recoverySaver.save(recovery);
        }}
      />
      {saveFailed ? (
        <Toast
          message={t("fitness.workout.saveFailed")}
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => void setsSaver.retry().then(() => recoverySaver.retry())}
            >
              {t("fitness.action.retry")}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}
