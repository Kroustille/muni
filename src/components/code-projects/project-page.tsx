"use client";

import { CircleCheck, Ellipsis, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import {
  HISTORY_PAGE,
  progressSummary,
  projectHistory,
  type HistoryDay,
} from "@/application/code-projects/history";
import { ideasOfProject, projectDays } from "@/application/code-projects/project-days";
import { projectEdit } from "@/application/direct-edit/project-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectLink } from "@/components/direct-edit/direct-link";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { LinkedSection } from "@/components/links/linked-section";
import { DoneTodayButton } from "@/components/progress/done-today-button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import { safeExternalUrl } from "@/domain/external-url";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import {
  PROJECTS_HREF,
  displayProjectLink,
  historyMonthLabel,
  progressSummaryText,
  projectLinkIssue,
  shiftDay,
} from "./code-projects-format";
import { markCodeProjectsRendered } from "./code-projects-marks";
import { DayPickerSheet } from "./day-picker-sheet";
import { ProjectActionsSheet, type ProjectAction } from "./project-actions-sheet";
import { ProjectDayEntry, useDaysWithWordsLeft } from "./project-day-entry";
import { ProjectIdeasSection } from "./project-ideas-section";
import { useCodeProjects, useProjectTidy, useRecordProgress } from "./use-code-projects";

const MAIN = "mx-auto flex w-full max-w-3xl flex-col p-4 md:pt-8";
const QUIET_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 font-semibold text-plume transition-colors duration-150 hover:bg-plume-pale";
const NO_DAYS: ReadonlySet<string> = new Set();

/** What the page shows of the project, its days and its ideas. */
type ProjectData = {
  project: CodeProject;
  progress: readonly CodeProgress[];
  ideas: readonly Item[];
};

/**
 * A project (020 US1–US2, ui-routes § Project page), read and edited where it is read (028): its name
 * and link, « Avancé aujourd'hui » in one tap, « Hier » and « Autre jour… », and « Tes avancées » by
 * month, with the note of each day. Everything reads and writes on the device.
 */
export function ProjectPage({ projectId }: { projectId: string }) {
  return (
    <DirectEditScope key={projectId} owner={{ kind: "code_project", id: projectId }}>
      <ProjectView projectId={projectId} />
    </DirectEditScope>
  );
}

function ProjectView({ projectId }: { projectId: string }) {
  const { ready, today, projects, progress, ideas } = useCodeProjects();
  const { openField } = useDirectEdit();
  const wordsLeft = useDaysWithWordsLeft(projectId);
  const [held, setHeld] = useState(NO_DAYS);
  const [removedHere, setRemovedHere] = useState(false);
  const lastLive = useRef<ProjectData | null>(null);

  // SC-006: the page is on screen with its data (once per visit).
  const marked = useRef(false);
  useEffect(() => {
    if (!ready || marked.current) return;
    marked.current = true;
    markCodeProjectsRendered("project");
  }, [ready]);

  const onHeld = useCallback((day: string, isHeld: boolean) => {
    setHeld((before) => {
      const next = new Set(before);
      if (isHeld) next.add(day);
      else next.delete(day);
      return next;
    });
  }, []);

  const project = projects.find((row) => row.id === projectId);
  const isLive = project !== undefined && project.deletedAt === null;
  // Brought back by « Annuler »: a later deletion may come from elsewhere.
  useEffect(() => {
    if (isLive) setRemovedHere(false);
  }, [isLive]);

  if (!ready) return <main className="p-4" aria-busy="true" />;

  const live: ProjectData | null = isLive
    ? {
        project,
        progress: progress.filter((row) => row.projectId === projectId),
        ideas: ideasOfProject(ideas, projectId),
      }
    : null;
  if (live !== null) lastLive.current = live;
  // Deleted elsewhere while a text is open: the typing goes on, and leaving it says so.
  const typing = (openField !== null || held.size > 0) && !removedHere;
  const shown = live ?? (typing ? lastLive.current : null);
  if (shown !== null)
    return (
      <LiveProject
        data={shown}
        today={today}
        held={held}
        wordsLeft={wordsLeft ?? NO_DAYS}
        onHeld={onHeld}
        onRemoved={() => setRemovedHere(true)}
      />
    );
  return (
    <GoneProject
      projectId={projectId}
      exists={project !== undefined}
      removedElsewhere={!removedHere && lastLive.current !== null}
      dayWordsLeft={wordsLeft !== null && wordsLeft.size > 0}
    />
  );
}

/**
 * Deleted, or never there. « Restaurer » shows when it was deleted from somewhere else, or when
 * words were left in it or in one of its days (028 US4); after « Supprimer » here, the toast has
 * « Annuler ».
 */
function GoneProject({
  projectId,
  exists,
  removedElsewhere,
  dayWordsLeft,
}: {
  projectId: string;
  exists: boolean;
  removedElsewhere: boolean;
  dayWordsLeft: boolean;
}) {
  const owner = { kind: "code_project" as const, id: projectId };
  const wordsLeft = useWordsLeft(owner) === true || dayWordsLeft;
  return (
    <main className={`${MAIN} gap-6`}>
      <DetailBackLink href={PROJECTS_HREF} label={t("codeProjects.list.title")} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="project-gone">
          {t(exists ? "codeProjects.page.deleted" : "codeProjects.page.notFound")}
        </p>
        {exists && (removedElsewhere || wordsLeft) ? <GoneRestore owner={owner} /> : null}
        <Link href={PROJECTS_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("codeProjects.page.backToList")}
        </Link>
      </div>
    </main>
  );
}

function LiveProject({
  data: { project, progress, ideas },
  today,
  held,
  wordsLeft,
  onHeld,
  onRemoved,
}: {
  data: ProjectData;
  today: string;
  /** Days whose note is being typed. */
  held: ReadonlySet<string>;
  /** Days with words left on the device. */
  wordsLeft: ReadonlySet<string>;
  onHeld(day: string, held: boolean): void;
  onRemoved(): void;
}) {
  const router = useRouter();
  const record = useRecordProgress();
  const tidy = useProjectTidy();
  const [sheet, setSheet] = useState<"picker" | "menu" | null>(null);
  const [visible, setVisible] = useState(HISTORY_PAGE);
  const closeSheet = () => setSheet(null);

  // 024 FR-013: a day counts when it was recorded or when an idea of the project was realized on it.
  const allDays = projectDays(progress, ideas);
  const yesterday = shiftDay(today, -1);
  const todayCounts = allDays.has(today);
  const yesterdayCounts = allDays.has(yesterday);
  const summary = progressSummary(progress, today, ideas);

  /** As last seen: a day removed elsewhere stays while its note is typed. */
  const lastSeen = useRef(new Map<string, HistoryDay>());
  const history = projectHistory(
    progress,
    visible,
    ideas,
    [...new Set([...held, ...wordsLeft])].map((day) => ({
      id: day,
      progressOn: day,
      note: held.has(day) ? (lastSeen.current.get(day)?.note ?? null) : null,
      progress: null,
      ideas: [],
    })),
  );
  for (const { days } of history.months)
    for (const day of days)
      if (allDays.has(day.progressOn)) lastSeen.current.set(day.progressOn, day);

  const openers = useRef(new Map<string, () => void>());
  const onOpener = useCallback((day: string, open: (() => void) | null) => {
    if (open === null) openers.current.delete(day);
    else openers.current.set(day, open);
  }, []);
  /** In the gesture's own task: iOS shows the keyboard for nothing else. */
  const openDay = (day: string) => {
    const before = [...allDays.keys()].filter((other) => other >= day).length;
    flushSync(() => {
      closeSheet();
      setVisible((count) => Math.max(count, before));
    });
    openers.current.get(day)?.();
  };

  const otherDayRef = useRef<HTMLButtonElement>(null);
  const onRemovedByKey = useCallback(() => otherDayRef.current?.focus(), []);

  return (
    <main className={`${MAIN} gap-5`} data-editing="direct">
      <div className="flex items-center justify-between gap-3">
        <DetailBackLink href={PROJECTS_HREF} label={t("codeProjects.list.title")} />
        <IconButton
          label={t("codeProjects.page.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setSheet("menu")}
          data-testid="project-menu"
        />
      </div>

      {/* With a keyboard, « Modifier le nom » shows above the name: it has room under « ⋯ ». */}
      <header className="flex flex-col gap-2 [@media(hover:hover)]:pt-6">
        <ProjectName project={project} />
        {project.archivedAt !== null ? (
          <div>
            <Chip domain="code">{t("codeProjects.page.archived")}</Chip>
          </div>
        ) : null}
        <EditHint />
      </header>

      <section className="flex flex-col gap-2" data-testid="project-progress">
        <DoneTodayButton
          pressed={todayCounts}
          label={t("codeProjects.page.today")}
          onPress={() => {
            if (todayCounts) openDay(today);
            else void record(project);
          }}
          fullWidth
          testId="project-today"
        />
        {todayCounts && allDays.get(today)?.progress?.note == null && !held.has(today) ? (
          <button
            type="button"
            className={`${QUIET_LINK} -ml-2 w-fit`}
            aria-label={t("codeProjects.page.addNoteFor", {
              date: formatCalendarDateFr(today, today),
            })}
            onClick={() => openDay(today)}
            data-testid="project-today-note"
          >
            {t("codeProjects.page.addNote")}
          </button>
        ) : null}
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={yesterdayCounts}
            className={QUIET_LINK}
            onClick={() => {
              if (yesterdayCounts) openDay(yesterday);
              else void record(project, yesterday);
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
            ref={otherDayRef}
            type="button"
            className={QUIET_LINK}
            onClick={() => setSheet("picker")}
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

      <ProjectLink project={project} />

      <ProjectIdeasSection projectId={project.id} ideas={ideas} today={today} />

      <section aria-labelledby="project-history" className="flex flex-col gap-3">
        <h2 id="project-history" className="text-base">
          {t("codeProjects.page.history")}
        </h2>
        {history.total === 0 ? (
          <p className="text-sourdine" data-testid="project-history-empty">
            {t("codeProjects.page.emptyHistory")}
          </p>
        ) : null}
        {history.months.map((month) => (
          <div key={month.month} className="flex flex-col">
            <p className="surtitre mb-1 text-sourdine">{historyMonthLabel(month.month)}</p>
            <ul className="flex flex-col">
              {month.days.map((day) => (
                <ProjectDayEntry
                  // Not the row's id: a note typed on a day held only by ideas gives it one.
                  key={day.progressOn}
                  projectId={project.id}
                  day={day}
                  today={today}
                  gone={!allDays.has(day.progressOn)}
                  held={held.has(day.progressOn)}
                  wordsLeft={wordsLeft.has(day.progressOn)}
                  onOpener={onOpener}
                  onHeld={onHeld}
                  onRemovedByKey={onRemovedByKey}
                />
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
      </section>

      <LinkedSection
        target={{ kind: "code_project", id: project.id }}
        testId="project-linked"
        pickerTestId="project-link-picker"
        direct
      />

      <ProjectActionsSheet
        project={sheet === "menu" ? project : null}
        actions={[project.archivedAt === null ? "archive" : "unarchive", "delete"]}
        onAction={(current, action: ProjectAction) => {
          if (action === "archive") void tidy.archive(current);
          else if (action === "unarchive") void tidy.unarchive(current);
          else if (action === "delete") {
            onRemoved();
            void tidy.remove(current).then(() => router.push(PROJECTS_HREF));
          }
        }}
        onClose={closeSheet}
        testIdPrefix="project-menu"
        testId="project-menu-sheet"
      />
      <DayPickerSheet
        open={sheet === "picker"}
        today={today}
        recordedDays={new Set(allDays.keys())}
        onClose={closeSheet}
        onRecord={async (day) => {
          await record(project, day);
        }}
        onOpenDay={openDay}
      />
    </main>
  );
}

function ProjectName({ project: { id, name } }: { project: CodeProject }) {
  return (
    <div>
      <DirectText
        field="name"
        name={t("edit.name.name")}
        as="h1"
        value={name}
        rules={TEXT_RULES.code_project.name!}
        className="text-2xl leading-[1.1] font-extrabold tracking-[-0.01em]"
        edit={(value) => projectEdit(id, () => ({ name: value ?? "" }))}
        messages={{
          changed: t("edit.saved.name"),
          blank: t("edit.nameBack"),
          tooLong: t("codeProjects.field.nameTooLong"),
        }}
        frame={(words): ReactNode => <div data-testid="project-title">{words}</div>}
      />
      <UnfinishedOffer field="name" />
    </div>
  );
}

/** « Rangement »: the link, opened or changed, as on a track; « + Lien » without one. */
function ProjectLink({ project: { id, url } }: { project: CodeProject }) {
  const { openField, open } = useDirectEdit();
  const link = url === null ? null : safeExternalUrl(url);
  return (
    <div className="flex flex-col gap-2 empty:hidden">
      <SettingsSection>
        {url !== null || openField === "url" ? (
          <SettingsLine field="url" label={t("codeProjects.page.link")}>
            <DirectLink
              field="url"
              name={t("edit.name.link")}
              url={url}
              check={projectLinkIssue}
              edit={(next) => projectEdit(id, () => ({ url: next }))}
              messages={{
                changed: t("edit.saved.link"),
                added: t("edit.added.link"),
                removed: t("edit.removed.link"),
              }}
            >
              {link !== null ? (
                <>
                  <span className="w-full wrap-anywhere" data-testid="project-link-address">
                    {/* A long address goes to the next line after a « / » when it can. */}
                    {displayProjectLink(link)
                      .split(/(?<=\/)/u)
                      .map((part, index) => (
                        <Fragment key={index}>
                          {index > 0 ? <wbr /> : null}
                          {part}
                        </Fragment>
                      ))}
                  </span>
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("codeProjects.page.linkNewTab", {
                      link: displayProjectLink(link),
                    })}
                    className={buttonClasses({ variant: "quiet", size: "sm", className: "-ml-3" })}
                    data-testid="project-link"
                  >
                    <ExternalLink className="size-4" strokeWidth={1.75} aria-hidden />
                    {t("codeProjects.page.openLink")}
                  </a>
                </>
              ) : null}
            </DirectLink>
          </SettingsLine>
        ) : null}
      </SettingsSection>
      <UnfinishedOffer field="url" />
      <AddLine
        fields={
          url === null
            ? [
                {
                  field: "url",
                  label: t("codeProjects.page.link"),
                  name: t("edit.addName.link"),
                  onOpen: () => open("url"),
                },
              ]
            : []
        }
      />
    </div>
  );
}
