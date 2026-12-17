"use client";

import { ArrowUpRight, CircleCheck, Ellipsis } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

import { HISTORY_PAGE, progressSummary, projectHistory } from "@/application/code-projects/history";
import { ideasOfProject, projectDays } from "@/application/code-projects/project-days";
import { getCodeProgressUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { LinkedSection } from "@/components/links/linked-section";
import { DoneTodayButton } from "@/components/progress/done-today-button";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import { safeExternalUrl } from "@/domain/external-url";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import {
  PROJECTS_HREF,
  displayProjectLink,
  historyDayLabel,
  historyMonthLabel,
  progressSummaryText,
  shiftDay,
} from "./code-projects-format";
import { DayPickerSheet } from "./day-picker-sheet";
import { NoteSheet, type NoteTarget } from "./note-sheet";
import { ProjectActionsSheet, type ProjectAction } from "./project-actions-sheet";
import { ProjectIdeasSection } from "./project-ideas-section";
import { ProjectSheet } from "./project-sheet";
import { useCodeProjects, useProjectTidy, useRecordProgress } from "./use-code-projects";
import { markCodeProjectsRendered } from "./code-projects-marks";

const QUIET_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 font-semibold text-plume transition-colors duration-150 hover:bg-plume-pale";
const NOTE_TEXT = "font-voice text-[1.0625rem] leading-[1.45] break-words text-encre italic";

/** Which sheet is open: a note (from the done state), a day (history), or the day picker. */
type OpenSheet =
  | { kind: "note"; target: NoteTarget }
  | { kind: "day"; target: NoteTarget }
  | { kind: "picker" }
  | { kind: "menu" }
  | { kind: "edit" }
  | null;

/**
 * A project (020 US1–US2, ui-routes § Project page): its name and link, « Avancé aujourd'hui »
 * in one tap, « Hier » and « Autre jour… », the note of a day, and « Tes avancées » by month.
 * Everything reads and writes on the device.
 */
export function ProjectPage({ projectId }: { projectId: string }) {
  const { ready, today, projects, progress, ideas } = useCodeProjects();
  const record = useRecordProgress();
  const { showUndo } = useUndoDelete();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [visible, setVisible] = useState(HISTORY_PAGE);
  const router = useRouter();
  const tidy = useProjectTidy();
  // SC-006: the page is on screen with its data (once per visit).
  const marked = useRef(false);
  useEffect(() => {
    if (!ready || marked.current) return;
    marked.current = true;
    markCodeProjectsRendered("project");
  }, [ready]);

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
  // 024 FR-013: a day counts when it was recorded or when an idea of the project was realized on it.
  const ownIdeas = ideasOfProject(ideas, projectId);
  const allDays = projectDays(days, ownIdeas);
  const byDay = new Map(days.map((row) => [row.progressOn, row]));
  const yesterday = shiftDay(today, -1);
  const todayRow = byDay.get(today);
  const todayCounts = allDays.has(today);
  const yesterdayCounts = allDays.has(yesterday);
  const link = project.url === null ? null : safeExternalUrl(project.url);
  const history = projectHistory(days, visible, ownIdeas);
  const summary = progressSummary(days, today, ownIdeas);

  /** The note of `day`; a day held only by ideas is recorded by its first note (FR-014). */
  const target = (day: string): NoteTarget => {
    const row = byDay.get(day);
    return { projectId, day, note: row?.note ?? null, recorded: row !== undefined };
  };

  async function removeDay(day: string) {
    const useCases = await getCodeProgressUseCases();
    await useCases.removeProgress(projectId, day);
    setSheet(null);
    showUndo({
      message: t("codeProjects.toast.removed"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await useCases.restoreProgress(projectId, day);
      },
    });
  }

  const dayDate = (day: string) => formatCalendarDateFr(day, today);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex items-center justify-between gap-3">
        {back}
        <IconButton
          label={t("codeProjects.page.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setSheet({ kind: "menu" })}
          data-testid="project-menu"
        />
      </div>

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
            aria-label={t("codeProjects.page.linkNewTab", { link: displayProjectLink(link) })}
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
          pressed={todayCounts}
          label={t("codeProjects.page.today")}
          onPress={() => {
            if (todayCounts) setSheet({ kind: "note", target: target(today) });
            else void record(project);
          }}
          fullWidth
          testId="project-today"
        />
        {todayCounts ? (
          (todayRow?.note ?? null) === null ? (
            <button
              type="button"
              className={`${QUIET_LINK} -ml-2 w-fit`}
              aria-label={t("codeProjects.page.addNoteFor", { date: dayDate(today) })}
              onClick={() => setSheet({ kind: "note", target: target(today) })}
              data-testid="project-today-note"
            >
              {t("codeProjects.page.addNote")}
            </button>
          ) : (
            <button
              type="button"
              className={`-ml-2 min-h-11 rounded-control px-2 text-left hover:bg-brume ${NOTE_TEXT}`}
              title={t("codeProjects.page.editNoteFor", { date: dayDate(today) })}
              onClick={() => setSheet({ kind: "note", target: target(today) })}
              data-testid="project-today-note"
            >
              {todayRow?.note}
            </button>
          )
        ) : null}
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={yesterdayCounts}
            className={QUIET_LINK}
            onClick={() => {
              if (yesterdayCounts) {
                setSheet({ kind: "day", target: target(yesterday) });
              } else void record(project, yesterday);
            }}
            data-testid="project-yesterday"
          >
            {yesterdayCounts ? (
              <CircleCheck className="size-4" strokeWidth={2.25} aria-hidden />
            ) : null}
            {t("codeProjects.page.yesterday")}
          </button>
          <span aria-hidden className="text-sourdine">
            ·
          </span>
          <button
            type="button"
            className={QUIET_LINK}
            onClick={() => setSheet({ kind: "picker" })}
            data-testid="project-other-day"
          >
            {t("codeProjects.page.otherDay")}
          </button>
        </div>
      </section>

      {summary !== null ? (
        <p className="text-sm font-medium text-sourdine" data-testid="project-summary">
          {progressSummaryText(summary)}
        </p>
      ) : null}

      <ProjectIdeasSection projectId={projectId} ideas={ideas} today={today} />

      <section aria-labelledby="project-history" className="flex flex-col gap-3">
        <h2 id="project-history" className="text-base">
          {t("codeProjects.page.history")}
        </h2>
        {history.total === 0 ? (
          <p className="text-sourdine" data-testid="project-history-empty">
            {t("codeProjects.page.emptyHistory")}
          </p>
        ) : (
          <>
            {history.months.map((month) => (
              <div key={month.month} className="flex flex-col">
                <p className="surtitre mb-1 text-sourdine">{historyMonthLabel(month.month)}</p>
                <ul className="flex flex-col">
                  {month.days.map((row) => (
                    <li
                      key={row.id}
                      className="border-b border-trait last:border-b-0"
                      data-testid="project-day"
                      data-day={row.progressOn}
                    >
                      <button
                        type="button"
                        className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] flex-col items-start justify-center gap-0.5 rounded-control px-2 py-1.5 text-left hover:bg-brume"
                        onClick={() => setSheet({ kind: "day", target: target(row.progressOn) })}
                        data-testid="project-day-row"
                        data-day={row.progressOn}
                      >
                        <span className="font-semibold text-encre first-letter:uppercase">
                          {historyDayLabel(row.progressOn, today)}
                        </span>
                        {row.note !== null ? (
                          <span className={NOTE_TEXT}>{row.note}</span>
                        ) : (
                          <span className="text-sm font-semibold text-plume">
                            {row.progress === null
                              ? t("projectIdeas.history.addNote")
                              : t("codeProjects.page.addNote")}
                          </span>
                        )}
                      </button>
                      {row.ideas.length > 0 ? <DayIdeas ideas={row.ideas} /> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {history.hasMore ? (
              <button
                type="button"
                className={`${QUIET_LINK} -ml-2 w-fit`}
                onClick={() => setVisible((count) => count + HISTORY_PAGE)}
                data-testid="project-days-more"
              >
                {t("codeProjects.page.more")}
              </button>
            ) : null}
          </>
        )}
      </section>

      <LinkedSection
        target={{ kind: "code_project", id: project.id }}
        testId="project-linked"
        pickerTestId="project-link-picker"
      />

      <NoteSheet
        target={sheet?.kind === "note" ? sheet.target : null}
        dateLabel={sheet?.kind === "note" ? dayDate(sheet.target.day) : ""}
        onClose={() => setSheet(null)}
      />
      <NoteSheet
        target={sheet?.kind === "day" ? sheet.target : null}
        dateLabel={sheet?.kind === "day" ? dayDate(sheet.target.day) : ""}
        title={
          sheet?.kind === "day" ? capitalize(historyDayLabel(sheet.target.day, today)) : undefined
        }
        testId="project-day-sheet"
        onClose={() => setSheet(null)}
        extra={
          sheet?.kind === "day" && sheet.target.recorded !== false ? (
            <button
              type="button"
              className="-ml-2 min-h-11 w-fit rounded-control px-2 font-semibold text-sourdine hover:bg-brume hover:text-encre"
              onClick={() => void removeDay(sheet.target.day)}
              data-testid="project-day-remove"
            >
              {t("codeProjects.day.remove")}
            </button>
          ) : null
        }
      />
      <ProjectActionsSheet
        project={sheet?.kind === "menu" ? project : null}
        actions={["edit", project.archivedAt === null ? "archive" : "unarchive", "delete"]}
        onAction={(current, action: ProjectAction) => {
          if (action === "edit") setSheet({ kind: "edit" });
          else if (action === "archive") void tidy.archive(current);
          else if (action === "unarchive") void tidy.unarchive(current);
          else if (action === "delete") {
            void tidy.remove(current).then(() => router.push(PROJECTS_HREF));
          }
        }}
        onClose={() => setSheet((open) => (open?.kind === "menu" ? null : open))}
        testIdPrefix="project-menu"
        testId="project-menu-sheet"
      />
      <ProjectSheet
        open={sheet?.kind === "edit"}
        project={project}
        onClose={() => setSheet(null)}
      />
      <DayPickerSheet
        open={sheet?.kind === "picker"}
        today={today}
        recordedDays={new Set(allDays.keys())}
        onClose={() => setSheet(null)}
        onRecord={async (day) => {
          await record(project, day);
        }}
        onOpenDay={(day) => {
          if (allDays.has(day)) setSheet({ kind: "day", target: target(day) });
        }}
      />
    </main>
  );
}

const TITLES_SLOT = "\u0000";

/**
 * « Réalisé : Export CSV, Tri par date » under a day (024 FR-016): each title opens its idea. The
 * line is cut with « … » when it is too long.
 */
function DayIdeas({ ideas }: { ideas: readonly Item[] }) {
  const [before, after = ""] = t("projectIdeas.history.realized", { titles: TITLES_SLOT }).split(
    TITLES_SLOT,
  );
  return (
    <p
      className="-mt-1 truncate pb-2 text-sm leading-6 text-sourdine"
      data-testid="project-day-ideas"
    >
      {before}
      {ideas.map((idea, index) => (
        <Fragment key={idea.id}>
          {index > 0 ? ", " : null}
          <Link
            href={`/items/${idea.id}`}
            className="font-semibold text-plume hover:underline"
            data-testid="project-day-idea"
          >
            {ideaDisplayTitle(idea)}
          </Link>
        </Fragment>
      ))}
      {after}
    </p>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
