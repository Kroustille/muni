"use client";

import { useParams } from "next/navigation";

import { PLACE_CONFIG } from "@/components/people-places/entity-config";
import { EntityPage } from "@/components/people-places/entity-page";

export default function PlaceDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <EntityPage key={id} config={PLACE_CONFIG} id={id} />;
}
