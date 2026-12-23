"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { summarizeProjects, type ProjectSummary } from "@/application/code-projects/derived";
import type { RecordResult } from "@/application/code-projects/progress-use-cases";
import {
  getCodeProgressUseCases,
  getCodeProjectUseCases,
  getItemUseCases,
  getProjectIdeaUseCases,
  runAsUndo,
  subscribeSyncStatus,
} from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { recordedToast } from "./code-projects-format";
import { markCodeProjectsLoad, markCodeWriteStart, markCodeWritten } from "./code-projects-marks";

export type CodeProjectsState = {
  /** False until the device store answered once. */
  ready: boolean;
  /** The device's calendar day the state was read on. */
  today: string;
  /** Every project on the device, deleted ones included (undo windows, « Projet supprimé »). */
  projects: readonly CodeProject[];
  /** Live progress of live projects. */
  progress: readonly CodeProgress[];
  /** Live ideas that belong to a project (024): their realization days are days of progress. */
  ideas: readonly Item[];
  /** Live projects (archived included), sorted (FR-012). */
  summaries: readonly ProjectSummary[];
};

/**
 * Projects and their progress, read from IndexedDB (offline), again after every local write,
 * when a sync run ends (another device may have recorded a day) and when the app comes back to
 * the foreground (the day may have changed).
 */
export function useCodeProjects(): CodeProjectsState {
  const [data, setData] = useState<{
    ready: boolean;
    today: string;
    projects: CodeProject[];
    progress: CodeProgress[];
    ideas: Item[];
  }>({ ready: false, today: "", projects: [], progress: [], ideas: [] });

  useEffect(() => {
    let cancelled = false;
    const stops: (() => void)[] = [];
    let previousSync: string | undefined;
    markCodeProjectsLoad();

    const refresh = async () => {
      const [projectsUc, progressUc, projectIdeasUc] = await Promise.all([
        getCodeProjectUseCases(),
        getCodeProgressUseCases(),
        getProjectIdeaUseCases(),
      ]);
      const [projects, progress, ideas] = await Promise.all([
        projectsUc.listProjects({ includeDeleted: true }),
        progressUc.listProgress(),
        projectIdeasUc.listIdeasWithProject(),
      ]);
      if (!cancelled) {
        setData({ ready: true, today: progressUc.today(), projects, progress, ideas });
      }
    };

    void Promise.all([getCodeProjectUseCases(), getCodeProgressUseCases(), getItemUseCases()]).then(
      ([projectsUc, progressUc, itemsUc]) => {
        if (cancelled) return;
        stops.push(projectsUc.subscribe(() => void refresh()));
        stops.push(progressUc.subscribe(() => void refresh()));
        // 024: an idea realized, reopened or moved changes the days of its project.
        stops.push(itemsUc.subscribe(() => void refresh()));
        void refresh();
      },
    );
    void subscribeSyncStatus((state) => {
      if (previousSync !== undefined && previousSync !== "idle" && state === "idle") {
        void refresh();
      }
      previousSync = state;
    }).then((stop) => {
      if (cancelled) stop();
      else stops.push(stop);
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      for (const stop of stops) stop();
    };
  }, []);

  const summaries = useMemo(
    () => summarizeProjects(data.projects, data.progress, data.today, data.ideas),
    [data.projects, data.progress, data.today, data.ideas],
  );

  return { ...data, summaries };
}

/**
 * Archive (« « Carnet » rejoint les archives. »), unarchive, and delete (« Projet supprimé :
 * Carnet »), each but unarchive with « Annuler » for 5 s (020 US3).
 */
export function useProjectTidy() {
  const { showUndo } = useUndoDelete();
  const archive = useCallback(
    async (project: Pick<CodeProject, "id" | "name">) => {
      const useCases = await getCodeProjectUseCases();
      await useCases.archiveProject(project.id);
      showUndo({
        message: t("codeProjects.toast.archived", { name: project.name }),
        actionLabel: t("action.cancel"),
        onUndo: () => runAsUndo(async () => void (await useCases.unarchiveProject(project.id))),
      });
    },
    [showUndo],
  );
  const unarchive = useCallback(async (project: Pick<CodeProject, "id">) => {
    const useCases = await getCodeProjectUseCases();
    await useCases.unarchiveProject(project.id);
  }, []);
  const remove = useCallback(
    async (project: Pick<CodeProject, "id" | "name">) => {
      // 024 FR-020: the project's ideas go with it, and « Annuler » brings them back with it.
      const useCases = await getProjectIdeaUseCases();
      const deletion = await useCases.deleteProjectWithIdeas(project.id);
      showUndo({
        message: t("codeProjects.toast.deleted", { name: project.name }),
        actionLabel: t("action.cancel"),
        // 028 FR-018: its realized ideas come back without a celebration.
        onUndo: () => runAsUndo(() => useCases.restoreProjectWithIdeas(deletion)),
      });
    },
    [showUndo],
  );
  return { archive, unarchive, remove };
}

/**
 * One tap « Avancé aujourd'hui » / « Hier » / a picked day: records it, then offers « Annuler »
 * for 5 s. A day already recorded writes nothing and resolves `already_recorded` (the caller
 * opens the note, or says « Déjà noté aujourd'hui. »).
 */
export function useRecordProgress() {
  const { showUndo } = useUndoDelete();
  return useCallback(
    async (project: Pick<CodeProject, "id" | "name">, day?: string): Promise<RecordResult> => {
      markCodeWriteStart();
      const useCases = await getCodeProgressUseCases();
      const today = useCases.today();
      const result = await useCases.recordProgress(project.id, day ?? today);
      markCodeWritten();
      if (result.kind !== "already_recorded") {
        showUndo({
          message: recordedToast(project.name, result.progress.progressOn, today),
          actionLabel: t("action.cancel"),
          onUndo: () => runAsUndo(() => useCases.undoRecord(result)),
        });
      }
      return result;
    },
    [showUndo],
  );
}
