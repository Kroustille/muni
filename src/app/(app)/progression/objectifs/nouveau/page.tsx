"use client";

import { useRouter } from "next/navigation";

import { GoalForm } from "@/components/progression/goal-form";

/** New goal (015 T1545): opens the goal once it is saved locally (offline included). */
export default function NewGoalPage() {
  const router = useRouter();
  return (
    <GoalForm
      onSaved={(goal) => router.replace(`/progression/objectifs/${goal.id}`)}
      onCancel={() => router.push("/progression")}
    />
  );
}
