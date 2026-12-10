"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { WorkoutLogEditor } from "@/components/fitness/workout-log-editor";
import { getFitnessWorkoutUseCases } from "@/composition/client";
import { personalRecordExerciseIds } from "@/domain/fitness/progression";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

export default function FitnessWorkoutPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [workout, setWorkout] = useState<FitnessWorkoutLog | undefined>();
  const [allLogs, setAllLogs] = useState<FitnessWorkoutLog[]>([]);

  useEffect(() => {
    void getFitnessWorkoutUseCases().then(async (uc) => {
      const log = await uc.getWorkout(params.id);
      const logs = await uc.listWorkouts();
      setWorkout(log);
      setAllLogs(logs);
    });
  }, [params.id]);

  const prIds = useMemo(
    () => (workout === undefined ? new Set<string>() : personalRecordExerciseIds(workout, allLogs)),
    [workout, allLogs],
  );

  if (workout === undefined) return null;

  return (
    <div className="mx-auto max-w-lg p-4">
      <WorkoutLogEditor
        workout={workout}
        prExerciseIds={prIds}
        onUpdate={(loggedExercises) => {
          setWorkout((prev) => (prev === undefined ? prev : { ...prev, loggedExercises }));
          void getFitnessWorkoutUseCases().then(async (uc) => {
            const updated = await uc.updateLoggedExercises(workout.id, loggedExercises);
            setWorkout(updated);
          });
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
        onRecovery={async (recovery) => {
          const uc = await getFitnessWorkoutUseCases();
          const updated = await uc.updateRecovery(workout.id, recovery);
          setWorkout(updated);
        }}
      />
    </div>
  );
}
