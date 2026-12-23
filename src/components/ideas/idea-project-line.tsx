"use client";

import { FolderCode, FolderInput, FolderMinus, FolderPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { projectHref } from "@/components/code-projects/code-projects-format";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { FieldRead } from "@/components/direct-edit/field-read";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { localTodayKey } from "@/components/rows/row-parts";
import { effectiveRealizedOn, type Item } from "@/domain/item";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { ProjectPickerSheet } from "./project-picker-sheet";
import type { IdeaProjectState } from "./use-idea-project";
import { useProjectIdeaActions } from "./use-project-idea-actions";

const QUIET =
  "-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-left text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre";

/** A project idea's realization reads « Réalisée le 16 déc. » here, not in the dates line. */
export function showsRealizedDay(item: Item): boolean {
  return (item.projectId ?? null) !== null && effectiveRealizedOn(item) !== null;
}

/**
 * The idea's project on its read view (024 FR-004, FR-023): « Projet : Muni », a link to the
 * project; a realized one's « Réalisée le {jour} », touched to change it (028); « Changer de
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
  const [failed, setFailed] = useState(false);
  const [today] = useState(localTodayKey);
  const realizedOn = showsRealizedDay(item) ? effectiveRealizedOn(item) : null;

  const dayFocus = useSheetFocus("realizedOn", realizedOn !== null);
  const run = (task: Promise<void>) => {
    setFailed(false);
    task.catch(() => setFailed(true));
  };

  if (project === null && !canPick && realizedOn === null) return null;

  return (
    <div
      className="flex flex-col gap-1"
      data-testid="idea-project-line"
      {...(project === null ? {} : { "data-field": "project", "data-pattern": "people" })}
    >
      {project !== null ? (
        <>
          <Link
            href={projectHref(project.id)}
            className="inline-flex min-h-11 w-fit max-w-full items-center gap-2 self-start rounded-control text-[0.9375rem] font-semibold text-plume hover:underline"
            data-testid="idea-project"
          >
            <FolderCode aria-hidden className="size-4 shrink-0" strokeWidth={2} />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {t("projectIdeas.detail.project", { name: project.name })}
            </span>
          </Link>
          {realizedOn !== null ? (
            <FieldRead
              field="realizedOn"
              pattern="date"
              name={t("projectIdeas.detail.dayName")}
              value={formatCalendarDateFr(realizedOn, today)}
              onOpen={() => setChangingDay(true)}
            >
              <p className="text-[0.9375rem] text-encre" data-testid="idea-realized-on">
                {t("projectIdeas.detail.realizedOn", {
                  date: formatCalendarDateFr(realizedOn, today),
                })}
              </p>
            </FieldRead>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2">
            {canPick ? (
              <button
                type="button"
                className={QUIET}
                onClick={() => setPicking(true)}
                data-testid="edit-change"
              >
                <FolderInput aria-hidden className="size-4" strokeWidth={2} />
                {t("projectIdeas.menu.changeProject")}
              </button>
            ) : null}
            <button
              type="button"
              className={QUIET}
              onClick={() => run(actions.detach(item))}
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
      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
      <DateSheet
        open={changingDay && realizedOn !== null}
        onClose={() => {
          setChangingDay(false);
          dayFocus.closed();
        }}
        title={t("projectIdeas.detail.dayQuestion")}
        value={realizedOn}
        today={today}
        chips={["today", "yesterday"]}
        onPick={(day) => run(actions.changeDay(item, day))}
      />
      <ProjectPickerSheet
        open={picking}
        excludeId={project?.id ?? null}
        onPick={(picked) => run(actions.assign(item, picked))}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}
