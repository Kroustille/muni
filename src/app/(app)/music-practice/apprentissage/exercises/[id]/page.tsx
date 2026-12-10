"use client";

import { useParams } from "next/navigation";

import { ExerciseDetail } from "@/components/music-practice/exercise-detail";

export default function ExerciseDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <ExerciseDetail id={id} />;
}
