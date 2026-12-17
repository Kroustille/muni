"use client";

import { useCallback, useMemo } from "react";

import type { ProjectIdeaChange } from "@/application/project-ideas/project-idea-use-cases";
import { getItemUseCases, getProjectIdeaUseCases } from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

/** The gestures on a project idea that come with a toast. */
export type ProjectIdeaActions = {
  /** The check: realized today (or on `day`), « Annuler » restores the exact previous state. */
  realize(idea: Item, day?: string): Promise<void>;
  /** « Changer la date » of a realized idea. */
  changeDay(idea: Item, day: string): Promise<void>;
  reopen(idea: Item): Promise<void>;
  archive(idea: Item): Promise<void>;
  /** « Rattacher à un projet » / « Changer de projet ». */
  assign(idea: Item, project: { id: string; name: string }): Promise<void>;
  detach(idea: Item): Promise<void>;
  remove(idea: Item): Promise<void>;
};

/**
 * 024: the toasts of the project idea gestures (project page and read view). Every change goes
 * through the 024 use cases, and « Annuler » replays its undo token, so the idea comes back to
 * its exact status, day, rank and project (FR-017), not to the end of the open ideas.
 */
export function useProjectIdeaActions(): ProjectIdeaActions {
  const { showUndo } = useUndoDelete();

  const withUndo = useCallback(
    (message: string, change: ProjectIdeaChange) => {
      showUndo({
        message,
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await (await getProjectIdeaUseCases()).undo(change.undo);
        },
      });
    },
    [showUndo],
  );

  const realizedMessage = useCallback(async (idea: Item, day: string) => {
    const useCases = await getProjectIdeaUseCases();
    const today = useCases.today();
    const title = ideaDisplayTitle(idea);
    return day === today
      ? t("projectIdeas.toast.realized", { title })
      : t("projectIdeas.toast.realizedDay", { title, date: formatCalendarDateFr(day, today) });
  }, []);

  const realize = useCallback(
    async (idea: Item, day?: string) => {
      const useCases = await getProjectIdeaUseCases();
      const on = day ?? useCases.today();
      const change = await useCases.realizeIdea(idea.id, on);
      withUndo(await realizedMessage(idea, on), change);
    },
    [realizedMessage, withUndo],
  );

  const changeDay = useCallback(
    async (idea: Item, day: string) => {
      const change = await (await getProjectIdeaUseCases()).changeRealizedDay(idea.id, day);
      withUndo(await realizedMessage(idea, day), change);
    },
    [realizedMessage, withUndo],
  );

  const reopen = useCallback(
    async (idea: Item) => {
      const change = await (await getProjectIdeaUseCases()).reopenIdea(idea.id);
      withUndo(t("projectIdeas.toast.reopened", { title: ideaDisplayTitle(idea) }), change);
    },
    [withUndo],
  );

  const archive = useCallback(
    async (idea: Item) => {
      const change = await (await getProjectIdeaUseCases()).archiveProjectIdea(idea.id);
      withUndo(t("projectIdeas.toast.archived"), change);
    },
    [withUndo],
  );

  const assign = useCallback(
    async (idea: Item, project: { id: string; name: string }) => {
      const useCases = await getProjectIdeaUseCases();
      const change =
        (idea.projectId ?? null) === null
          ? await useCases.attachIdea(idea.id, project.id)
          : await useCases.moveIdea(idea.id, project.id);
      withUndo(t("projectIdeas.toast.moved", { name: project.name }), change);
    },
    [withUndo],
  );

  const detach = useCallback(
    async (idea: Item) => {
      const change = await (await getProjectIdeaUseCases()).detachIdea(idea.id);
      withUndo(t("projectIdeas.toast.detached"), change);
    },
    [withUndo],
  );

  const remove = useCallback(
    async (idea: Item) => {
      const items = await getItemUseCases();
      await items.deleteItem(idea.id);
      showUndo({
        message: t("projectIdeas.toast.deleted"),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await items.restoreItem(idea.id);
        },
      });
    },
    [showUndo],
  );

  return useMemo(
    () => ({ realize, changeDay, reopen, archive, assign, detach, remove }),
    [realize, changeDay, reopen, archive, assign, detach, remove],
  );
}
