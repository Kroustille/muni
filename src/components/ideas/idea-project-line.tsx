"use client";

import { CalendarCheck, FolderCode, FolderInput, FolderMinus, FolderPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { projectHref } from "@/components/code-projects/code-projects-format";
import { DayPickerSheet } from "@/components/code-projects/day-picker-sheet";
import { localTodayKey } from "@/components/rows/row-parts";
import { effectiveRealizedOn, type Item } from "@/domain/item";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { ProjectPickerSheet } from "./project-picker-sheet";
import type { IdeaProjectState } from "./use-idea-project";
import { useProjectIdeaActions } from "./use-project-idea-actions";

const QUIET =
  "-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre";

/** A project idea's realization reads « Réalisée le 16 déc. » here, not in the dates line. */
export function showsRealizedDay(item: Item): boolean {
  return (item.projectId ?? null) !== null && effectiveRealizedOn(item) !== null;
}

/**
 * The idea's project on its read view (024 FR-004, FR-023): « Projet : Muni », a link to the
 * project; a realized one's « Réalisée le {jour} » with « Changer la date » (US2); « Changer de
 * projet » and « Détacher du projet ». A free idea offers « Rattacher à un projet ». An idea whose
 * project is gone here reads as a free idea (orphan rule). The project is read by the screen
 * (`useIdeaProject`), which also names it in the back link.
 */
export function IdeaProjectLine({
  item,
  ideaProject,
}: {
  item: Item;
  ideaProject: IdeaProjectState;
}) {
  const { project, canPick } = ideaProject;
  const actions = useProjectIdeaActions();
  const [picking, setPicking] = useState(false);
  const [changingDay, setChangingDay] = useState(false);
  const [today] = useState(localTodayKey);
  const realizedOn = showsRealizedDay(item) ? effectiveRealizedOn(item) : null;

  if (project === null && !canPick && realizedOn === null) return null;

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
          {realizedOn !== null ? (
            <div className="flex flex-wrap items-center gap-x-2">
              <p className="text-[0.9375rem] text-encre" data-testid="idea-realized-on">
                {t("projectIdeas.detail.realizedOn", {
                  date: formatCalendarDateFr(realizedOn, today),
                })}
              </p>
              <button
                type="button"
                className={`${QUIET} ml-0 text-plume`}
                onClick={() => setChangingDay(true)}
                data-testid="idea-change-day"
              >
                <CalendarCheck aria-hidden className="size-4" strokeWidth={2} />
                {t("projectIdeas.detail.changeDay")}
              </button>
            </div>
          ) : null}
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
        <>
          {realizedOn !== null ? (
            <p className="text-[0.9375rem] text-encre" data-testid="idea-realized-on">
              {t("projectIdeas.detail.realizedOn", {
                date: formatCalendarDateFr(realizedOn, today),
              })}
            </p>
          ) : null}
          {canPick ? (
            <button
              type="button"
              className={QUIET}
              onClick={() => setPicking(true)}
              data-testid="idea-attach"
            >
              <FolderPlus aria-hidden className="size-4" strokeWidth={2} />
              {t("projectIdeas.menu.attach")}
            </button>
          ) : null}
        </>
      )}
      <DayPickerSheet
        open={changingDay && realizedOn !== null}
        today={today}
        initialDay={realizedOn ?? undefined}
        title={t("projectIdeas.detail.changeDay")}
        confirmLabel={t("projectIdeas.dayPicker.confirm")}
        testId="project-idea-day-picker"
        onClose={() => setChangingDay(false)}
        onRecord={(day) => actions.changeDay(item, day)}
      />
      <ProjectPickerSheet
        open={picking}
        excludeId={project?.id ?? null}
        onPick={(picked) => void actions.assign(item, picked)}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}
