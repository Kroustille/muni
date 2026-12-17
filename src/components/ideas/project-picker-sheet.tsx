"use client";

import { FolderCode } from "lucide-react";
import { useEffect, useState } from "react";

import { getCodeProjectUseCases } from "@/composition/client";
import { Sheet } from "@/components/ui/Sheet";
import type { CodeProject } from "@/domain/code-project";
import { t } from "@/i18n";

export type PickedProject = Pick<CodeProject, "id" | "name">;

/** Live, non-archived projects by name (the choices of « Projet », FR-003, FR-004). */
export async function pickableProjects(): Promise<PickedProject[]> {
  const projects = await (await getCodeProjectUseCases()).listProjects();
  return projects
    .filter((project) => project.deletedAt === null && project.archivedAt === null)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
}

/**
 * « Quel projet ? » (024 FR-004): « Rattacher à un projet » and « Changer de projet » pick one of
 * the live, non-archived projects; the idea's current project is left out.
 */
export function ProjectPickerSheet({
  open,
  excludeId,
  onPick,
  onClose,
}: {
  open: boolean;
  /** The idea's current project. */
  excludeId?: string | null;
  onPick: (project: PickedProject) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return <ProjectPickerList excludeId={excludeId ?? null} onPick={onPick} onClose={onClose} />;
}

function ProjectPickerList({
  excludeId,
  onPick,
  onClose,
}: {
  excludeId: string | null;
  onPick: (project: PickedProject) => void;
  onClose: () => void;
}) {
  const [projects, setProjects] = useState<PickedProject[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void pickableProjects().then((rows) => {
      if (!cancelled) setProjects(rows.filter((project) => project.id !== excludeId));
    });
    return () => {
      cancelled = true;
    };
  }, [excludeId]);

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("projectIdeas.picker.title")}
      testId="project-picker-sheet"
    >
      {projects === null ? (
        <div className="min-h-24" aria-busy="true" />
      ) : projects.length === 0 ? (
        <p className="pb-4 text-sourdine" data-testid="project-picker-empty">
          {t("projectIdeas.picker.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-1 pb-2">
          {projects.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold text-encre transition-colors duration-150 hover:bg-brume"
                onClick={() => {
                  onClose();
                  onPick(project);
                }}
              >
                <FolderCode
                  aria-hidden
                  className="size-5 shrink-0 text-sourdine"
                  strokeWidth={1.75}
                />
                <span className="min-w-0 truncate">{project.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
