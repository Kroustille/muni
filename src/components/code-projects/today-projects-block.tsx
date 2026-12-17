"use client";

import Link from "next/link";
import { useState } from "react";

import type { ProjectSummary } from "@/application/code-projects/derived";
import type { TodayProject } from "@/application/today/today-use-cases";
import { getCodeProgressUseCases } from "@/composition/client";
import { DoneTodayButton } from "@/components/progress/done-today-button";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { projectHref, projectIdeaNextText, projectRowMeta } from "./code-projects-format";
import { NoteSheet, type NoteTarget } from "./note-sheet";
import { ProjectIconTile } from "./project-row";
import { useRecordProgress } from "./use-code-projects";

/**
 * Aujourd'hui « Projets » (020 FR-024): up to 3 recent projects, each with **Avancé aujourd'hui**.
 * One tap records today with « Annuler »; a tap on the done state opens today's note.
 */
export function TodayProjectsBlock({
  projects,
  today,
}: {
  projects: readonly TodayProject[];
  today: string;
}) {
  const record = useRecordProgress();
  const [note, setNote] = useState<NoteTarget | null>(null);

  if (projects.length === 0) return null;

  async function openTodayNote(summary: ProjectSummary) {
    const progress = await (await getCodeProgressUseCases()).listProgress(summary.project.id);
    const row = progress.find((entry) => entry.progressOn === today);
    if (row !== undefined)
      setNote({ projectId: row.projectId, day: row.progressOn, note: row.note });
  }

  return (
    <section
      data-testid="today-projects"
      aria-labelledby="today-projects-title"
      className="flex flex-col gap-2"
    >
      <h2 id="today-projects-title" className="surtitre">
        {t("codeProjects.today.title")}
      </h2>
      <ul className="flex flex-col rounded-card border border-trait bg-carte">
        {projects.map((summary) => (
          <li
            key={summary.project.id}
            data-testid="today-project-row"
            className="flex items-center gap-3 border-b border-trait px-3 py-2 last:border-b-0"
          >
            <ProjectIconTile size="sm" />
            <Link
              href={projectHref(summary.project.id)}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-control"
            >
              {/* Two lines before an ellipsis: the toggle leaves little room at 390 px. */}
              <span className="line-clamp-2 font-semibold break-words text-encre">
                {summary.project.name}
              </span>
              <span className="truncate text-[0.8125rem] text-sourdine">
                {projectRowMeta(summary, today)}
              </span>
              <NextIdeaLine text={projectIdeaNextText(summary.ideas)} />
            </Link>
            <DoneTodayButton
              pressed={summary.recordedToday}
              label={t("codeProjects.today.toggle")}
              doneLabel={t("codeProjects.today.toggleDone")}
              ariaLabel={t("codeProjects.today.toggleA11y", { name: summary.project.name })}
              onPress={() => {
                if (summary.recordedToday) void openTodayNote(summary);
                else void record(summary.project);
              }}
              size="sm"
              testId="today-project-toggle"
            />
          </li>
        ))}
      </ul>
      <NoteSheet
        target={note}
        dateLabel={note === null ? "" : formatCalendarDateFr(note.day, today)}
        onClose={() => setNote(null)}
      />
    </section>
  );
}

/** 024 FR-019: « Prochaine : {titre} », one line cut with « … »; nothing without open ideas. */
function NextIdeaLine({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <span className="truncate text-[0.8125rem] text-encre" data-testid="today-project-next">
      {text}
    </span>
  );
}
