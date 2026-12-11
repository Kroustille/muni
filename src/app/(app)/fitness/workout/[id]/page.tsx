"use client";

import { useParams } from "next/navigation";
import { WorkoutScreen } from "@/components/fitness/workout-screen";

export default function FitnessWorkoutPage() {
  const params = useParams<{ id: string }>();
  return <WorkoutScreen workoutId={params.id} />;
}
