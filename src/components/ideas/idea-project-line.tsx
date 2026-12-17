"use client";

import { FolderCode, FolderInput, FolderMinus, FolderPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { getCodeProjectUseCases } from "@/composition/client";
import { projectHref } from "@/components/code-projects/code-projects-format";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { ProjectPickerSheet, pickableProjects, type PickedProject } from "./project-picker-sheet";
import { useProjectIdeaActions } from "./use-project-idea-actions";

const QUIET =
  "-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre";

/** The idea's live project (archived included), or null; whether any project can be picked. */
function useIdeaProject(projectId: string | null): {
  project: PickedProject | null;
  canPick: boolean;
} {
  const [state, setState] = useState<{ project: PickedProject | null; canPick: boolean }>({
    project: null,
    canPick: false,
  });

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    const refresh = async () => {
      const useCases = await getCodeProjectUseCases();
      const [project, pickable] = await Promise.all([
        projectId === null ? Promise.resolve(undefined) : useCases.getProject(projectId),
        pickableProjects(),
      ]);
      if (cancelled) return;
      setState({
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
  }, [projectId]);

  return state;
}

/**
 * The idea's project on its read view (024 FR-004, FR-023): « Projet : Muni », a link to the
 * project, with « Changer de projet » and « Détacher du projet »; a free idea offers « Rattacher
 * à un projet ». An idea whose project is gone here reads as a free idea (orphan rule).
 */
export function IdeaProjectLine({ item }: { item: Item }) {
  const { project, canPick } = useIdeaProject(item.projectId ?? null);
  const actions = useProjectIdeaActions();
  const [picking, setPicking] = useState(false);

  if (project === null && !canPick) return null;

  return (
    <div className="flex flex-col gap-1" data-testid="idea-project-line">
      {project !== null ? (
        <>
          <Link
            href={projectHref(project.id)}
            className="inline-flex min-h-11 w-fit max-w-full items-center gap-2 self-start rounded-control text-[0.9375rem] font-semibold text-plume hover:underline"
            data-testid="idea-project"
          >
            <FolderCode aria-hidden className="size-4 shrink-0" strokeWidth={2} />
            <span className="truncate">
              {t("projectIdeas.detail.project", { name: project.name })}
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-2">
            {canPick ? (
              <button
                type="button"
                className={QUIET}
                onClick={() => setPicking(true)}
                data-testid="idea-change-project"
              >
                <FolderInput aria-hidden className="size-4" strokeWidth={2} />
                {t("projectIdeas.menu.changeProject")}
              </button>
            ) : null}
            <button
              type="button"
              className={QUIET}
              onClick={() => void actions.detach(item)}
              data-testid="idea-detach"
            >
              <FolderMinus aria-hidden className="size-4" strokeWidth={2} />
              {t("projectIdeas.menu.detach")}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className={QUIET}
          onClick={() => setPicking(true)}
          data-testid="idea-attach"
        >
          <FolderPlus aria-hidden className="size-4" strokeWidth={2} />
          {t("projectIdeas.menu.attach")}
        </button>
      )}
      <ProjectPickerSheet
        open={picking}
        excludeId={project?.id ?? null}
        onPick={(picked) => void actions.assign(item, picked)}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}
