"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { summarizeProjects, type ProjectSummary } from "@/application/code-projects/derived";
import type { RecordResult } from "@/application/code-projects/progress-use-cases";
import {
  getCodeProgressUseCases,
  getCodeProjectUseCases,
  subscribeSyncStatus,
} from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import { t } from "@/i18n";
import { recordedToast } from "./code-projects-format";

export type CodeProjectsState = {
  /** False until the device store answered once. */
  ready: boolean;
  /** The device's calendar day the state was read on. */
  today: string;
  /** Every project on the device, deleted ones included (undo windows, « Projet supprimé »). */
  projects: readonly CodeProject[];
  /** Live progress of live projects. */
  progress: readonly CodeProgress[];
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
  }>({ ready: false, today: "", projects: [], progress: [] });

  useEffect(() => {
    let cancelled = false;
    const stops: (() => void)[] = [];
    let previousSync: string | undefined;

    const refresh = async () => {
      const [projectsUc, progressUc] = await Promise.all([
        getCodeProjectUseCases(),
        getCodeProgressUseCases(),
      ]);
      const [projects, progress] = await Promise.all([
        projectsUc.listProjects({ includeDeleted: true }),
        progressUc.listProgress(),
      ]);
      if (!cancelled) setData({ ready: true, today: progressUc.today(), projects, progress });
    };

    void Promise.all([getCodeProjectUseCases(), getCodeProgressUseCases()]).then(
      ([projectsUc, progressUc]) => {
        if (cancelled) return;
        stops.push(projectsUc.subscribe(() => void refresh()));
        stops.push(progressUc.subscribe(() => void refresh()));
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
    () => summarizeProjects(data.projects, data.progress, data.today),
    [data.projects, data.progress, data.today],
  );

  return { ...data, summaries };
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
      const useCases = await getCodeProgressUseCases();
      const today = useCases.today();
      const result = await useCases.recordProgress(project.id, day ?? today);
      if (result.kind !== "already_recorded") {
        showUndo({
          message: recordedToast(project.name, result.progress.progressOn, today),
          actionLabel: t("action.cancel"),
          onUndo: () => useCases.undoRecord(result),
        });
      }
      return result;
    },
    [showUndo],
  );
}
