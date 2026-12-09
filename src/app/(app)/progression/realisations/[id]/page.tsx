"use client";

import { useParams } from "next/navigation";

import { AchievementDetail } from "@/components/progression/achievement-detail";

export default function AchievementDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <AchievementDetail key={id} id={id} />;
}
