"use client";

import { useParams } from "next/navigation";

import { SouvenirDetail } from "@/components/memories/souvenir-detail";

export default function SouvenirDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <SouvenirDetail key={id} id={id} />;
}
