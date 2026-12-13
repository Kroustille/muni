"use client";

import { PLACE_CONFIG } from "@/components/people-places/entity-config";
import { EntityList } from "@/components/people-places/entity-list";

/** 017 ui-routes: Souvenirs › « Ton carnet » › Lieux. */
export default function PlacesPage() {
  return <EntityList config={PLACE_CONFIG} />;
}
