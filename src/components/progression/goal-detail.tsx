"use client";

import Link from "next/link";
import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import type { GoalDetail, GoalUseCases } from "@/application/memories-growth/goal-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { getGoalUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { domainColor, domainTint } from "@/components/list-type-visual";
import { capitalize } from "@/components/memories/souvenir-format";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { Toast } from "@/components/ui/Toast";
import type { GoalCheckin } from "@/domain/goal";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatRelativeDayFr } from "@/i18n/format";
import {
  countedEventView,
  goalGaugeColor,
  goalPeriodLabel,
  goalPhaseLine,
  goalResultLine,
  type CountedEventView,
} from "./goal-format";
import { GoalForm } from "./goal-form";
import { useLiveGoals } from "./goal-live";
import { GoalProgressBar } from "./goal-progress-bar";
import { GoalCheckinSheet, GoalReflectionSheet } from "./goal-sheets";

const UNDO_MS = 5_000;
const LIST_HREF = "/progression";

type ToastState = { message: string; undoLabel: string; undo: () => Promise<unknown> };

const QUIET_ACTION =
  "-ml-3 min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre";

function iconColor(domain: CountedEventView["domain"]): string {
  return domain === "souvenirs" ? "var(--aube-texte)" : domainColor(domain);
}

function CountedRow({ view, today }: { view: CountedEventView; today: string }) {
  const Icon = view.icon;
  const content = (
    <>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: domainTint(view.domain, 16), color: iconColor(view.domain) }}
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold break-words">
          {view.title}
        </span>
        <span className="text-[0.8125rem] font-medium text-sourdine">
          {`${view.label} · ${formatRelativeDayFr(view.occurredOn, today)}`}
        </span>
      </span>
    </>
  );
  return (
    <li data-testid="goal-counted-row">
      {view.href ? (
        <Link
          href={view.href}
          className="-mx-2 flex min-h-14 items-center gap-3 rounded-control px-2 py-1.5 hover:bg-brume"
        >
          {content}
        </Link>
      ) : (
        <div className="flex min-h-14 items-center gap-3 py-1.5">{content}</div>
      )}
    </li>
  );
}

function CheckinRow({
  checkin,
  today,
  onRemove,
}: {
  checkin: GoalCheckin;
  today: string;
  onRemove: () => void;
}) {
  const day = capitalize(formatRelativeDayFr(checkin.occurredOn, today));
  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5" data-testid="goal-checkin-row">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[0.9375rem] font-semibold">{day}</span>
        {checkin.note ? (
          <span className="font-voice text-[0.9375rem] leading-[1.4] break-words whitespace-pre-line text-encre">
            {checkin.note}
          </span>
        ) : null}
      </span>
      <IconButton
        label={t("progression.goals.checkin.remove").replace(
          "{date}",
          formatCalendarDateFr(checkin.occurredOn, today),
        )}
        icon={<X className="size-5" strokeWidth={2} />}
        onClick={onRemove}
        data-testid="goal-checkin-remove"
      />
    </li>
  );
}

function Section({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Card as="section" aria-labelledby={`${testId}-title`} data-testid={testId}>
      <h2 id={`${testId}-title`} className="mb-1 text-base">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/**
 * Goal detail (`/progression/objectifs/[id]`, 015 T1546): neutral progress, what was counted
 * (linking to its sources) or the check-ins, the end-of-period reflection prompt, archive /
 * reactivate and delete with undo. Every action is a local write: no route change, offline too.
 */
export function GoalDetailScreen({ id }: { id: string }) {
  const [today] = useState(() => souvenirCalendarDay());
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState("");
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [reflectionOpen, setReflectionOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const detail = useLiveGoals(
    async (useCases) => (await useCases.getGoal(id, { includeDeleted: true })) ?? null,
    [id],
  );

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), UNDO_MS);
  }, []);

  const run = useCallback(async (action: (useCases: GoalUseCases) => Promise<unknown>) => {
    await action(await getGoalUseCases());
  }, []);

  const undo = useCallback(async () => {
    if (toast === null) return;
    clearTimeout(toastTimer.current);
    setToast(null);
    await toast.undo();
  }, [toast]);

  if (detail === undefined) return <main className="p-4" aria-busy="true" />;

  const back = <DetailBackLink href={LIST_HREF} label={t("progression.tab.goals")} />;
  const toastView = toast ? (
    <Toast
      message={toast.message}
      action={
        <Button variant="secondary" onClick={() => void undo()} data-testid="goal-undo">
          {toast.undoLabel}
        </Button>
      }
    />
  ) : null;

  if (detail === null || detail.goal.deletedAt !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid="goal-gone">
            {toast ? t("progression.goals.detail.deleted") : t("progression.goals.error.notFound")}
          </p>
          <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
            {t("progression.goals.detail.backToList")}
          </Link>
        </div>
        {toastView}
      </main>
    );
  }

  if (editing) {
    return (
      <GoalForm
        goal={detail.goal}
        onSaved={() => {
          setEditing(false);
          setStatus(t("progression.goals.saved"));
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <GoalDetailView
      detail={detail}
      today={today}
      back={back}
      status={status}
      onEdit={() => {
        setStatus("");
        setEditing(true);
      }}
      onCheckin={() => setCheckinOpen(true)}
      onReflection={() => setReflectionOpen(true)}
      onDismissPrompt={() => void run((useCases) => useCases.dismissReflectionPrompt(id))}
      onArchive={() =>
        void run(async (useCases) => {
          await useCases.archiveGoal(id);
          setStatus("");
          showToast({
            message: t("progression.goals.archivedDone"),
            undoLabel: t("action.cancel"),
            undo: () => run((again) => again.reactivateGoal(id)),
          });
        })
      }
      onReactivate={() => void run((useCases) => useCases.reactivateGoal(id))}
      onDelete={() =>
        void run(async (useCases) => {
          await useCases.deleteGoal(id);
          showToast({
            message: t("progression.goals.deleted"),
            undoLabel: t("action.undo"),
            undo: () => run((again) => again.restoreGoal(id)),
          });
        })
      }
      onRemoveCheckin={(checkinId) =>
        void run(async (useCases) => {
          await useCases.deleteCheckin(checkinId);
          showToast({
            message: t("progression.goals.checkin.removed"),
            undoLabel: t("action.cancel"),
            undo: () => run((again) => again.restoreCheckin(checkinId)),
          });
        })
      }
    >
      <GoalCheckinSheet
        open={checkinOpen}
        goal={detail.goal}
        today={today}
        onClose={() => setCheckinOpen(false)}
      />
      <GoalReflectionSheet
        open={reflectionOpen}
        goal={detail.goal}
        onClose={() => setReflectionOpen(false)}
        onSaved={() => setStatus("")}
      />
      {toastView}
    </GoalDetailView>
  );
}

function GoalDetailView({
  detail,
  today,
  back,
  status,
  onEdit,
  onCheckin,
  onReflection,
  onDismissPrompt,
  onArchive,
  onReactivate,
  onDelete,
  onRemoveCheckin,
  children,
}: {
  detail: GoalDetail;
  today: string;
  back: ReactNode;
  status: string;
  onEdit: () => void;
  onCheckin: () => void;
  onReflection: () => void;
  onDismissPrompt: () => void;
  onArchive: () => void;
  onReactivate: () => void;
  onDelete: () => void;
  onRemoveCheckin: (checkinId: string) => void;
  children: ReactNode;
}) {
  const { goal, progress, phase } = detail;
  const archived = goal.status === "archived";
  const manual = goal.targetKind !== "domain_count";
  const counted = progress.countedEvents.map(countedEventView);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex items-center justify-between gap-3">
        {back}
        <Button variant="quiet" onClick={onEdit} data-testid="goal-edit">
          {t("action.edit")}
        </Button>
      </div>

      <header className="flex flex-col gap-2">
        <p className="surtitre" data-testid="goal-period">
          {goalPeriodLabel(goal, today)}
        </p>
        <h1 className="text-2xl leading-[1.1] tracking-[-0.01em] break-words">{goal.title}</h1>
        {archived ? (
          <p className="text-sm text-sourdine" data-testid="goal-archived-note">
            {t("progression.goals.detail.archivedNote")}
          </p>
        ) : null}
      </header>

      <Card as="section" className="flex flex-col gap-3" data-testid="goal-progress-card">
        <p
          className="font-display text-[1.375rem] leading-tight font-bold tabular-nums"
          data-testid="goal-progress"
        >
          {goalResultLine(goal, progress, phase)}
        </p>
        <GoalProgressBar progress={progress} color={goalGaugeColor(goal)} size="lg" />
        <p className="text-sm text-sourdine" data-testid="goal-phase">
          {goalPhaseLine(goal, progress, phase, today)}
        </p>
        {manual && !archived ? (
          <div>
            <Button variant="secondary" onClick={onCheckin} data-testid="goal-checkin-add">
              <Plus className="size-5" strokeWidth={1.75} aria-hidden />
              {t("progression.goals.checkin.add")}
            </Button>
          </div>
        ) : null}
      </Card>

      {detail.reflectionDue ? (
        <Card as="section" className="flex flex-col gap-3" data-testid="goal-reflection-prompt">
          <div className="flex flex-col gap-1">
            <h2 className="text-base">{t("progression.goals.reflection.prompt")}</h2>
            <p className="text-sm text-sourdine">{t("progression.goals.reflection.promptHint")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onReflection} data-testid="goal-reflection-write">
              {t("progression.goals.reflection.write")}
            </Button>
            <Button
              variant="quiet"
              className="text-sourdine"
              onClick={onDismissPrompt}
              data-testid="goal-reflection-dismiss"
            >
              {t("progression.goals.reflection.dismiss")}
            </Button>
          </div>
        </Card>
      ) : null}

      {goal.reflection ? (
        <section className="flex flex-col gap-2" data-testid="goal-reflection">
          <h2 className="text-base">{t("progression.goals.reflection.title")}</h2>
          <p className="border-l-3 border-souvenir pl-3 font-voice text-[1.0625rem] leading-[1.45] break-words whitespace-pre-line">
            {goal.reflection}
          </p>
          <div>
            <button
              type="button"
              onClick={onReflection}
              className={QUIET_ACTION}
              data-testid="goal-reflection-edit"
            >
              {t("progression.goals.reflection.edit")}
            </button>
          </div>
        </section>
      ) : null}

      {manual ? (
        <Section title={t("progression.goals.detail.checkins")} testId="goal-checkins">
          {detail.checkins.length === 0 ? (
            <p className="py-2 text-sm text-sourdine">
              {t("progression.goals.detail.checkinsEmpty")}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-trait">
              {detail.checkins.map((checkin) => (
                <CheckinRow
                  key={checkin.id}
                  checkin={checkin}
                  today={today}
                  onRemove={() => onRemoveCheckin(checkin.id)}
                />
              ))}
            </ul>
          )}
        </Section>
      ) : (
        <Section title={t("progression.goals.detail.counted")} testId="goal-counted">
          {counted.length === 0 ? (
            <p className="py-2 text-sm text-sourdine">
              {t("progression.goals.detail.countedEmpty")}
            </p>
          ) : (
            <ul className="flex flex-col">
              {counted.map((view) => (
                <CountedRow key={view.key} view={view} today={today} />
              ))}
            </ul>
          )}
        </Section>
      )}

      <div className="flex flex-col gap-1">
        <p role="status" className="min-h-5 text-sm text-sourdine" data-testid="goal-save-status">
          {status}
        </p>
        <div className="flex flex-wrap gap-x-2">
          {goal.reflection === null && !detail.reflectionDue ? (
            <button
              type="button"
              onClick={onReflection}
              className={QUIET_ACTION}
              data-testid="goal-reflection-add"
            >
              {t("progression.goals.reflection.add")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={archived ? onReactivate : onArchive}
            className={QUIET_ACTION}
            data-testid={archived ? "goal-reactivate" : "goal-archive"}
          >
            {t(archived ? "progression.goals.reactivate" : "progression.goals.archive")}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className={QUIET_ACTION}
            data-testid="goal-delete"
          >
            {t("action.delete")}
          </button>
        </div>
      </div>

      {children}
    </main>
  );
}
