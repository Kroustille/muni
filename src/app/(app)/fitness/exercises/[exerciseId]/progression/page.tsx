"use client";

import { useParams } from "next/navigation";
import { ProgressionPage } from "@/components/fitness/progression-page";

export default function FitnessProgressionPage() {
  const params = useParams<{ exerciseId: string }>();
  return <ProgressionPage exerciseId={decodeURIComponent(params.exerciseId)} />;
}
