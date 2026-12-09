"use client";

import { useParams } from "next/navigation";

import { GoalDetailScreen } from "@/components/progression/goal-detail";

export default function GoalDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <GoalDetailScreen key={id} id={id} />;
}
