"use client";

import { useParams } from "next/navigation";
import { SessionPage } from "@/components/fitness/session-page";

export default function FitnessSessionPage() {
  const params = useParams<{ id: string }>();
  return <SessionPage templateId={params.id} />;
}
