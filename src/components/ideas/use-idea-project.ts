"use client";

import { useEffect, useState } from "react";

import { getCodeProjectUseCases } from "@/composition/client";
import { pickableProjects, type PickedProject } from "./project-picker-sheet";

export type IdeaProjectState = {
  /** The idea's live project (archived included), or null: none, deleted or never seen here. */
  project: PickedProject | null;
  /** Another live project could be picked (« Changer de projet », « Rattacher à un projet »). */
  canPick: boolean;
  /** The lookup for this `projectId` has completed (a just-changed project reads false). */
  resolved: boolean;
};

type Lookup = { forId: string | null; project: PickedProject | null; canPick: boolean };

/**
 * The idea's project, read once per read view and shared by its back link and its project line
 * (024). `enabled` false (an item that is not an idea) reads nothing.
 */
export function useIdeaProject(projectId: string | null, enabled = true): IdeaProjectState {
  const [lookup, setLookup] = useState<Lookup | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    const refresh = async () => {
      const useCases = await getCodeProjectUseCases();
      const [project, pickable] = await Promise.all([
        projectId === null ? Promise.resolve(undefined) : useCases.getProject(projectId),
        pickableProjects(),
      ]);
      if (cancelled) return;
      setLookup({
        forId: projectId,
        project: project === undefined ? null : { id: project.id, name: project.name },
        canPick: pickable.some((row) => row.id !== projectId),
      });
    };
    void refresh();
    void getCodeProjectUseCases().then((useCases) => {
      if (cancelled) return;
      stop = useCases.subscribe(() => void refresh());
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [projectId, enabled]);

  if (lookup === null) return { project: null, canPick: false, resolved: false };
  return {
    project: lookup.project,
    canPick: lookup.canPick,
    resolved: lookup.forId === projectId,
  };
}
