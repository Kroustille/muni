"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { DetailBackLink } from "@/components/DetailBackLink";
import { DoneTodayButton } from "@/components/progress/done-today-button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Chip } from "@/components/ui/Chip";
import { safeExternalUrl } from "@/domain/external-url";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { PROJECTS_HREF, displayProjectLink } from "./code-projects-format";
import { NoteSheet, type NoteTarget } from "./note-sheet";
import { useCodeProjects, useRecordProgress } from "./use-code-projects";

const QUIET_LINK =
  "inline-flex min-h-11 items-center gap-1 rounded-control px-2 font-semibold text-plume transition-colors duration-150 hover:bg-plume-pale";

/**
 * A project (020 US1, ui-routes § Project page): its name and link, « Avancé aujourd'hui » in one
 * tap, the note of the day. Everything reads and writes on the device.
 */
export function ProjectPage({ projectId }: { projectId: string }) {
  const { ready, today, projects, progress } = useCodeProjects();
  const record = useRecordProgress();
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);

  const back = <DetailBackLink href={PROJECTS_HREF} label={t("codeProjects.list.title")} />;

  if (!ready) return <main className="p-4" aria-busy="true" />;

  const project = projects.find((row) => row.id === projectId);
  if (project === undefined || project.deletedAt !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid="project-gone">
            {project === undefined
              ? t("codeProjects.page.notFound")
              : t("codeProjects.page.deleted")}
          </p>
          <Link href={PROJECTS_HREF} className={buttonClasses({ variant: "secondary" })}>
            {t("codeProjects.page.backToList")}
          </Link>
        </div>
      </main>
    );
  }

  const days = progress.filter((row) => row.projectId === projectId);
  const todayRow = days.find((row) => row.progressOn === today);
  const link = project.url === null ? null : safeExternalUrl(project.url);
  const openNote = (day: string, note: string | null) => setNoteTarget({ projectId, day, note });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex items-center justify-between gap-3">{back}</div>

      <header className="flex flex-col gap-2">
        <h1
          className="text-2xl leading-[1.1] font-extrabold tracking-[-0.01em] break-words"
          data-testid="project-title"
        >
          {project.name}
        </h1>
        {project.archivedAt !== null ? (
          <div>
            <Chip domain="code">{t("codeProjects.page.archived")}</Chip>
          </div>
        ) : null}
        {link !== null ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("codeProjects.page.linkNewTab").replace(
              "{link}",
              displayProjectLink(link),
            )}
            className="-ml-2 inline-flex min-h-11 w-fit max-w-full items-center gap-1 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale"
            data-testid="project-link"
          >
            <span className="truncate">{displayProjectLink(link)}</span>
            <ArrowUpRight className="size-4 shrink-0" strokeWidth={2} aria-hidden />
          </a>
        ) : null}
      </header>

      <section className="flex flex-col gap-2" data-testid="project-progress">
        <DoneTodayButton
          pressed={todayRow !== undefined}
          label={t("codeProjects.page.today")}
          onPress={() => {
            if (todayRow !== undefined) openNote(today, todayRow.note);
            else void record(project);
          }}
          fullWidth
          testId="project-today"
        />
        {todayRow !== undefined ? (
          todayRow.note === null ? (
            <button
              type="button"
              className={`${QUIET_LINK} -ml-2 w-fit`}
              aria-label={t("codeProjects.page.addNoteFor").replace("{date}", t("date.today"))}
              onClick={() => openNote(today, null)}
              data-testid="project-today-note"
            >
              {t("codeProjects.page.addNote")}
            </button>
          ) : (
            <button
              type="button"
              className="-ml-2 min-h-11 rounded-control px-2 text-left font-voice text-[1.0625rem] leading-[1.45] break-words text-encre italic hover:bg-brume"
              aria-label={t("codeProjects.page.editNoteFor").replace("{date}", t("date.today"))}
              onClick={() => openNote(today, todayRow.note)}
              data-testid="project-today-note"
            >
              {todayRow.note}
            </button>
          )
        ) : null}
      </section>

      <NoteSheet
        target={noteTarget}
        dateLabel={noteTarget ? formatCalendarDateFr(noteTarget.day, today) : ""}
        onClose={() => setNoteTarget(null)}
      />
    </main>
  );
}
