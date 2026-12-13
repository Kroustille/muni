"use client";

import { PERSON_CONFIG } from "@/components/people-places/entity-config";
import { EntityList } from "@/components/people-places/entity-list";

/** 017 ui-routes: Souvenirs › « Ton carnet » › Personnes. */
export default function PeoplePage() {
  return <EntityList config={PERSON_CONFIG} />;
}
