"use client";

import { useParams } from "next/navigation";

import { PERSON_CONFIG } from "@/components/people-places/entity-config";
import { EntityPage } from "@/components/people-places/entity-page";

export default function PersonDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <EntityPage key={id} config={PERSON_CONFIG} id={id} />;
}
