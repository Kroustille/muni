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
        {projects.map((summary) => {
          const next = projectIdeaNextText(summary.ideas);
          const nextId = `today-project-next-${summary.project.id}`;
          return (
            <li
              key={summary.project.id}
              data-testid="today-project-row"
              className="relative flex flex-col border-b border-trait px-3 py-2 last:border-b-0"
            >
              <div className="flex items-center gap-3">
                <ProjectIconTile size="sm" />
                {/* The link covers the whole row, the « Prochaine » line included (FR-019). */}
                <Link
                  href={projectHref(summary.project.id)}
                  aria-describedby={next === null ? undefined : nextId}
                  className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-control after:absolute after:inset-0"
                >
                  {/* Two lines before an ellipsis: the toggle leaves little room at 390 px. */}
                  <span className="line-clamp-2 font-semibold break-words text-encre">
                    {summary.project.name}
                  </span>
                  <span className="truncate text-[0.8125rem] text-sourdine">
                    {projectRowMeta(summary, today)}
                  </span>
                </Link>
                <div className="relative z-10 shrink-0">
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
                </div>
              </div>
              <NextIdeaLine id={nextId} text={next} />
            </li>
          );
        })}
      </ul>
      <NoteSheet
        target={note}
        dateLabel={note === null ? "" : formatCalendarDateFr(note.day, today)}
        onClose={() => setNote(null)}
      />
    </section>
  );
}

/**
 * 024 FR-019: « Prochaine : {titre} » under the row, aligned with the name and as wide as the
 * row (the toggle leaves little room beside the name at 390 px), one line cut with « … ».
 */
function NextIdeaLine({ id, text }: { id: string; text: string | null }) {
  if (text === null) return null;
  return (
    <p
      id={id}
      className="truncate pb-0.5 pl-12 text-[0.8125rem] text-encre"
      data-testid="today-project-next"
    >
      {text}
    </p>
  );
}
