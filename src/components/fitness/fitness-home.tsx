"use client";

import { CalendarX, Ellipsis, Settings, SkipForward } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { buttonClasses, iconButtonClasses } from "@/components/ui/button-styles";
import {
  ensureFitnessCatalogSeeded,
  getFitnessScheduleUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import { addCalendarDays } from "@/application/recap/period";
import {
  localCalendarDate,
  resolveTodayScheduledSessions,
  type TodayScheduledSession,
} from "@/application/fitness/today";
import { weekDays } from "@/domain/fitness/adherence";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { workoutSummary } from "@/domain/fitness/workout-summary";
import { formatCalendarDateFr } from "@/i18n/format";
import { t, tPlural } from "@/i18n";
import { ActionsSheet } from "./actions-sheet";
import { useStartWorkout } from "./busy-sheet";
import {
  fillMessage,
  formatClockTime,
  formatUpcomingDayFr,
  formatWorkoutSummary,
} from "./fitness-format";
import { NewSessionSheet } from "./new-session-sheet";
import { sessionLastDone, sortedTemplates } from "./session-meta";
import { WeekStrip } from "./week-strip";

const HOME_SESSIONS = 5;
const RECENT = 3;
const PLANNED_DAYS = 7;

type HomeData = {
  templates: FitnessSessionTemplate[];
  scheduled: FitnessScheduledSession[];
  logs: FitnessWorkoutLog[];
  skips: FitnessSkipRecord[];
};

function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <h2 className="surtitre">{children}</h2>
      {action}
    </div>
  );
}

/** Sport (019 ui-routes § Sport home, FR-060 to FR-062). */
export function FitnessHome() {
  const { showUndo } = useUndoDelete();
  const { start, sheet: busySheet } = useStartWorkout();
  const [data, setData] = useState<HomeData | null>(null);
  const [creating, setCreating] = useState(false);
  const [plannedMenu, setPlannedMenu] = useState<FitnessScheduledSession | null>(null);
  const [todayKey] = useState(() => localCalendarDate());

  const refresh = useCallback(async () => {
    const [templateUseCases, scheduleUseCases, workoutUseCases] = await Promise.all([
      getFitnessSessionTemplateUseCases(),
      getFitnessScheduleUseCases(),
      getFitnessWorkoutUseCases(),
    ]);
    const [templates, scheduled, logs, skips] = await Promise.all([
      templateUseCases.listTemplates(),
      scheduleUseCases.listScheduled(),
      workoutUseCases.listWorkouts(),
      workoutUseCases.listSkips(),
    ]);
    setData({ templates, scheduled, logs, skips });
  }, []);

  useEffect(() => {
    void ensureFitnessCatalogSeeded().then(refresh);
  }, [refresh]);

  if (data === null) return null;

  const templates = sortedTemplates(data.templates);
  const inProgress = data.logs.find((log) => log.status === "in_progress");
  const today = resolveTodayScheduledSessions(
    data.scheduled,
    data.templates,
    data.logs,
    data.skips,
    todayKey,
  );
  const featured: TodayScheduledSession | undefined =
    inProgress === undefined
      ? today.find((session) => session.status === "todo" && session.template !== null)
      : undefined;
  const lastPlannedDay = addCalendarDays(todayKey, PLANNED_DAYS - 1);
  const todayDone = new Set(
    today.filter((session) => session.status !== "todo").map((session) => session.scheduled.id),
  );
  const planned = data.scheduled
    .filter(
      (entry) =>
        entry.deletedAt === null &&
        entry.calendarDate >= todayKey &&
        entry.calendarDate <= lastPlannedDay &&
        entry.id !== featured?.scheduled.id &&
        !todayDone.has(entry.id),
    )
    .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.sortOrder - b.sortOrder);
  const titleOf = (entry: FitnessScheduledSession) =>
    data.templates.find((template) => template.id === entry.sessionTemplateId)?.title ??
    entry.titleSnapshot ??
    t("fitness.workout.defaultTitle");
  const recent = data.logs.filter((log) => log.status !== "in_progress").slice(0, RECENT);
  const week = weekDays(
    data.scheduled,
    data.templates,
    data.logs,
    data.skips,
    todayKey,
  );

  const unplan = async (id: string) => {
    const uc = await getFitnessScheduleUseCases();
    await uc.unplanifier(id);
    await refresh();
    showUndo({
      message: t("fitness.planned.removed"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        await uc.restorePlanned(id);
        await refresh();
      },
    });
  };

  /** « Passer »: the day reads « passé »; Annuler takes it back. */
  const skip = async (scheduledId: string) => {
    const uc = await getFitnessWorkoutUseCases();
    const record = await uc.skipScheduledSession(scheduledId);
    await refresh();
    showUndo({
      message: t("fitness.planned.skipped"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        await uc.unskipScheduledSession(record.id);
        await refresh();
      },
    });
  };
  const templateOf = (entry: FitnessScheduledSession) =>
    data.templates.find(
      (template) => template.id === entry.sessionTemplateId && template.deletedAt === null,
    );

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 p-4" data-testid="fitness-home">
      <header className="flex items-center justify-between gap-2">
        <h1>{t("fitness.home.title")}</h1>
        <FitnessSettingsLink />
      </header>

      {inProgress !== undefined ? (
        <section
          className="rounded-card bg-carte p-4 shadow-carte"
          data-testid="fitness-resume-card"
        >
          <p className="surtitre">{t("fitness.home.resume.title")}</p>
          <p className="mt-1 font-display text-lg font-bold text-encre">{inProgress.title}</p>
          <p className="text-sm text-sourdine">
            {fillMessage(t("fitness.home.resume.since"), {
              time: formatClockTime(inProgress.startedAt),
            })}
          </p>
          <Link
            href={`/fitness/workout/${inProgress.id}`}
            className={buttonClasses({ fullWidth: true, className: "mt-3" })}
            data-variant="primary"
            data-testid="fitness-resume"
          >
            {t("fitness.home.resume.action")}
          </Link>
        </section>
      ) : featured !== undefined && featured.template !== null ? (
        <section
          className="rounded-card bg-carte p-4 shadow-carte"
          data-testid="fitness-today-planned"
        >
          <p className="surtitre">{t("fitness.home.plannedToday")}</p>
          <p className="mt-1 font-display text-lg font-bold text-encre">{featured.title}</p>
          <div className="mt-3 flex flex-col gap-1">
            <Button
              fullWidth
              data-testid="fitness-start-session"
              onClick={() =>
                void start((uc) =>
                  uc.startWorkoutFromTemplate(featured.template!, featured.scheduled),
                )
              }
            >
              {t("fitness.action.start")}
            </Button>
            <Button
              variant="quiet"
              fullWidth
              data-testid="fitness-skip-session"
              onClick={() => void skip(featured.scheduled.id)}
            >
              {t("fitness.planned.skip")}
            </Button>
          </div>
        </section>
      ) : null}

      {planned.length > 0 ? (
        <section data-testid="fitness-planned-section">
          <SectionTitle>{t("fitness.home.planned.title")}</SectionTitle>
          <ul>
            {planned.map((entry) => {
              const template = templateOf(entry);
              const startable =
                entry.calendarDate === todayKey &&
                template !== undefined &&
                template.templateExercises.length > 0;
              return (
                <li
                  key={entry.id}
                  className="flex min-h-12 items-center gap-1 border-b border-trait"
                  data-testid="fitness-planned-row"
                >
                  <span className="min-w-0 flex-1 truncate text-encre">
                    {fillMessage(t("fitness.planned.row"), {
                      day: formatUpcomingDayFr(entry.calendarDate, todayKey),
                      title: titleOf(entry),
                    })}
                  </span>
                  {startable ? (
                    <Button
                      variant="quiet"
                      size="sm"
                      data-testid="fitness-planned-start"
                      onClick={() =>
                        void start((uc) => uc.startWorkoutFromTemplate(template, entry))
                      }
                    >
                      {t("fitness.action.start")}
                    </Button>
                  ) : null}
                  <IconButton
                    label={t("fitness.planned.menu")}
                    icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
                    data-testid="fitness-planned-menu"
                    onClick={() => setPlannedMenu(entry)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section data-testid="fitness-session-list">
        <SectionTitle
          action={
            templates.length > 0 ? (
              <Link
                href="/fitness/sessions"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-plume"
                data-testid="fitness-sessions-see-all"
              >
                {t("fitness.home.sessions.seeAll")}
              </Link>
            ) : undefined
          }
        >
          {t("fitness.home.sessions.title")}
        </SectionTitle>
        {templates.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sourdine">{t("fitness.home.sessions.empty")}</p>
            <Button
              variant={inProgress === undefined ? "primary" : "secondary"}
              data-testid="fitness-new-session"
              onClick={() => setCreating(true)}
            >
              {t("fitness.home.sessions.new")}
            </Button>
          </div>
        ) : (
          <ul>
            {templates.slice(0, HOME_SESSIONS).map((template) => (
              <li
                key={template.id}
                className="flex min-h-16 items-center gap-2 border-b border-trait py-2"
                data-testid="fitness-home-session-row"
              >
                {/* Title and summary make one link, tall enough to tap (FR-090). */}
                <Link
                  href={`/fitness/sessions/${template.id}`}
                  className="block min-h-11 min-w-0 flex-1 rounded-control"
                >
                  <span className="block truncate font-semibold text-encre">{template.title}</span>
                  <span className="block truncate text-[0.8125rem] text-sourdine">
                    {tPlural("fitness.sessions.exerciseCount", template.templateExercises.length)}
                    {" · "}
                    {sessionLastDone(template.id, data.logs, todayKey)}
                  </span>
                </Link>
                <Button
                  variant="quiet"
                  size="sm"
                  disabled={template.templateExercises.length === 0}
                  data-testid={`fitness-start-session-${template.id}`}
                  onClick={() => void start((uc) => uc.startWorkoutFromTemplate(template))}
                >
                  {t("fitness.action.start")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Button
        variant="secondary"
        fullWidth
        data-testid="fitness-free-workout"
        onClick={() => void start((uc) => uc.startFreeWorkout())}
      >
        {t("fitness.home.freeWorkout")}
      </Button>

      <WeekStrip view={week} todayKey={todayKey} />

      {recent.length > 0 ? (
        <section data-testid="fitness-recent">
          <SectionTitle
            action={
              <span className="flex gap-4">
                <Link
                  href="/fitness/history"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-plume"
                  data-testid="fitness-history-link"
                >
                  {t("fitness.home.recent.history")}
                </Link>
                <Link
                  href="/fitness/exercises"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-plume"
                  data-testid="fitness-exercises-link"
                >
                  {t("fitness.home.recent.exercises")}
                </Link>
              </span>
            }
          >
            {t("fitness.home.recent.title")}
          </SectionTitle>
          <ul>
            {recent.map((log) => (
              <li key={log.id} className="border-b border-trait py-2">
                <Link href={`/fitness/workout/${log.id}`} className="block">
                  <span className="block truncate font-semibold text-encre">{log.title}</span>
                  <span className="block truncate text-[0.8125rem] text-sourdine">
                    {formatCalendarDateFr(log.calendarDate, todayKey)}
                    {" · "}
                    {formatWorkoutSummary(workoutSummary(log))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ActionsSheet
        open={plannedMenu !== null}
        title={plannedMenu === null ? "" : titleOf(plannedMenu)}
        onClose={() => setPlannedMenu(null)}
        testId="fitness-planned-actions"
        actions={
          plannedMenu === null
            ? []
            : [
                ...(plannedMenu.calendarDate === todayKey
                  ? [
                      {
                        label: t("fitness.planned.skip"),
                        icon: <SkipForward className="size-5" strokeWidth={1.75} />,
                        testId: "fitness-planned-action-skip",
                        onSelect: () => void skip(plannedMenu.id),
                      },
                    ]
                  : []),
                {
                  label: t("fitness.planned.remove"),
                  icon: <CalendarX className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-planned-action-remove",
                  quiet: true,
                  onSelect: () => void unplan(plannedMenu.id),
                },
              ]
        }
      />
      <NewSessionSheet open={creating} onClose={() => setCreating(false)} />
      {busySheet}
    </div>
  );
}

/** Gear in the Sport header: the only entry point to /fitness/settings (016 ui-routes). */
function FitnessSettingsLink() {
  const label = t("fitness.settings.open");
  return (
    <Link
      href="/fitness/settings"
      aria-label={label}
      title={label}
      data-testid="fitness-settings-link"
      className={iconButtonClasses({})}
    >
      <Settings className="size-5" strokeWidth={1.75} aria-hidden />
    </Link>
  );
}
