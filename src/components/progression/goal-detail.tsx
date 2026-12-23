"use client";

import Link from "next/link";
import { Plus, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { goalEdit } from "@/application/direct-edit/goal-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { GoalDetail } from "@/application/memories-growth/goal-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { getDirectEdits, getGoalUseCases, runAsUndo } from "@/composition/client";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { DetailBackLink } from "@/components/DetailBackLink";
import { domainColor, domainTint } from "@/components/list-type-visual";
import { capitalize } from "@/components/memories/souvenir-format";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { useUndoDelete } from "@/components/UndoToast";
import type { Goal, GoalCheckin } from "@/domain/goal";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatRelativeDayFr } from "@/i18n/format";
import { GoalFollowSheet, GoalPeriodSheet } from "./goal-edit-sheets";
import {
  countedEventView,
  goalFollowLabel,
  goalGaugeColor,
  goalPeriodLabel,
  goalPhaseLine,
  goalResultLine,
  type CountedEventView,
} from "./goal-format";
import { useLiveGoals } from "./goal-live";
import { GoalProgressBar } from "./goal-progress-bar";
import { GoalCheckinSheet } from "./goal-sheets";

const LIST_HREF = "/progression";
const MAIN = "mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8";
const QUIET_ACTION =
  "min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre";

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
      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere] hyphens-auto">
        <span className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold">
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
        label={t("progression.goals.checkin.remove", {
          date: formatCalendarDateFr(checkin.occurredOn, today),
        })}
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
 * A goal (`/progression/objectifs/[id]`, 015 US3): read, and edited where it is read (028).
 * Every action is a local write, offline too.
 */
export function GoalDetailScreen({ id }: { id: string }) {
  return (
    <DirectEditScope owner={{ kind: "goal", id }}>
      <GoalPage id={id} />
    </DirectEditScope>
  );
}

function GoalPage({ id }: { id: string }) {
  const { openField } = useDirectEdit();
  const stored = useLiveGoals(
    async (useCases) => (await useCases.getGoal(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const [removedHere, setRemovedHere] = useState(false);
  const lastLive = useRef<GoalDetail | null>(null);
  if (stored && stored.goal.deletedAt === null) lastLive.current = stored;

  if (stored === undefined) return <main className="p-4" aria-busy="true" />;

  const live = stored !== null && stored.goal.deletedAt === null ? stored : null;
  // Deleted elsewhere while a text is open: the typing goes on, and leaving it says so.
  const shown = live ?? (openField !== null && !removedHere ? lastLive.current : null);
  if (shown !== null) return <LiveGoal detail={shown} onRemoved={setRemovedHere} />;
  return (
    <GoneGoal
      id={id}
      exists={stored !== null}
      removedHere={removedHere}
      removedElsewhere={!removedHere && lastLive.current !== null}
    />
  );
}

function LiveGoal({
  detail,
  onRemoved,
}: {
  detail: GoalDetail;
  onRemoved(removed: boolean): void;
}) {
  const { owner, openField, open, save, show } = useDirectEdit();
  const { showUndo } = useUndoDelete();
  const [today] = useState(() => souvenirCalendarDay());
  const [sheet, setSheet] = useState<"period" | "follow" | "checkin" | null>(null);
  const [failed, setFailed] = useState(false);
  const { goal, progress, phase } = detail;
  const { id, reflection } = goal;
  const archived = goal.status === "archived";
  const manual = goal.targetKind !== "domain_count";
  const counted = progress.countedEvents.map(countedEventView);
  const closeSheet = () => setSheet(null);

  const run = async (task: () => Promise<unknown>) => {
    setFailed(false);
    try {
      await task();
    } catch (error) {
      setFailed(!(error instanceof EditTargetGoneError));
    }
  };
  const remove = () =>
    run(async () => {
      onRemoved(true);
      try {
        show(await (await getDirectEdits()).remove(owner), t("progression.goals.deleted"));
      } catch (error) {
        onRemoved(false);
        throw error;
      }
    });
  const removeCheckin = (checkinId: string) =>
    run(async () => {
      const useCases = await getGoalUseCases();
      await useCases.deleteCheckin(checkinId);
      showUndo({
        message: t("progression.goals.checkin.removed"),
        actionLabel: t("action.cancel"),
        // 028 FR-018: a check-in put back never celebrates.
        onUndo: () => runAsUndo(async () => void (await useCases.restoreCheckin(checkinId))),
      });
    });
  const setStatus = (status: "active" | "archived") =>
    save(
      goalEdit(id, () => ({ status })),
      // « Réactiver » is undone by the same button (FR-022).
      status === "archived" ? t("progression.goals.archivedDone") : null,
    );

  const period = goalPeriodLabel(goal, today);
  const follow = goalFollowLabel(goal);

  return (
    <main className={MAIN} data-editing="direct">
      <DetailBackLink href={LIST_HREF} label={t("progression.tab.goals")} />

      <header className="flex flex-col">
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={goal.title}
          rules={TEXT_RULES.goal.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => goalEdit(id, () => ({ title: value ?? "" }))}
          messages={{
            changed: t("edit.saved.title"),
            tooLong: t("progression.goals.error.titleTooLong"),
          }}
        />
        <UnfinishedOffer field="title" />
        {archived ? (
          <p className="text-sm text-sourdine" data-testid="goal-archived-note">
            {t("progression.goals.detail.archivedNote")}
          </p>
        ) : null}
      </header>

      <EditHint />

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
            <Button
              variant="secondary"
              onClick={() => setSheet("checkin")}
              data-testid="goal-checkin-add"
            >
              <Plus className="size-5" strokeWidth={1.75} aria-hidden />
              {t("progression.goals.checkin.add")}
            </Button>
          </div>
        ) : null}
      </Card>

      {detail.reflectionDue && openField !== "reflection" ? (
        <ReflectionPrompt
          onWrite={() => open("reflection")}
          onDismiss={() =>
            void run(async () => (await getGoalUseCases()).dismissReflectionPrompt(id))
          }
        />
      ) : null}
      <Reflection goal={goal} />

      {/* « Comment suivre » is longer than the label column: the values stay aligned. */}
      <div className="[&_dl>div]:@min-[12rem]:grid-cols-[minmax(7.5rem,auto)_minmax(0,1fr)]">
        <SettingsSection>
          <SettingsLine field="period" label={t("progression.goals.field.period")}>
            <FieldRead
              field="period"
              pattern="date"
              name={t("edit.name.period")}
              value={period}
              onOpen={() => setSheet("period")}
            >
              <span data-testid="goal-period">{period}</span>
            </FieldRead>
          </SettingsLine>
          <SettingsLine field="follow" label={t("progression.goals.field.type")}>
            <FieldRead
              field="follow"
              pattern="choice"
              name={t("edit.name.follow")}
              value={follow}
              onOpen={() => setSheet("follow")}
            >
              <span data-testid="goal-follow">{follow}</span>
            </FieldRead>
          </SettingsLine>
        </SettingsSection>
      </div>

      <AddLine
        fields={
          reflection === null && !detail.reflectionDue
            ? [
                {
                  field: "reflection",
                  label: t("edit.label.reflection"),
                  name: t("edit.addName.reflection"),
                  onOpen: () => open("reflection"),
                },
              ]
            : []
        }
      />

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
                  onRemove={() => void removeCheckin(checkin.id)}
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

      <div className="-ml-3 flex flex-wrap items-center">
        <button
          type="button"
          onClick={() => void setStatus(archived ? "active" : "archived")}
          className={QUIET_ACTION}
          data-testid={archived ? "goal-reactivate" : "goal-archive"}
        >
          {t(archived ? "progression.goals.reactivate" : "progression.goals.archive")}
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          className={QUIET_ACTION}
          data-testid="goal-delete"
        >
          {t("action.delete")}
        </button>
        {failed ? (
          <p role="alert" className="pl-3 text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </div>

      <GoalPeriodSheet
        detail={detail}
        today={today}
        open={sheet === "period"}
        onClose={closeSheet}
      />
      <GoalFollowSheet detail={detail} open={sheet === "follow"} onClose={closeSheet} />
      <GoalCheckinSheet open={sheet === "checkin"} goal={goal} today={today} onClose={closeSheet} />
    </main>
  );
}

/** « Un mot sur cette période ? », once it is over; « Écrire » opens the text in its place. */
function ReflectionPrompt({ onWrite, onDismiss }: { onWrite(): void; onDismiss(): void }) {
  return (
    <Card as="section" className="flex flex-col gap-3" data-testid="goal-reflection-prompt">
      <div className="flex flex-col gap-1">
        <h2 className="text-base">{t("progression.goals.reflection.prompt")}</h2>
        <p className="text-sm text-sourdine">{t("progression.goals.reflection.promptHint")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={onWrite}
          // Left empty, the text gives the focus back here, as to a « + ».
          data-add="reflection"
          data-testid="goal-reflection-write"
        >
          {t("progression.goals.reflection.write")}
        </Button>
        <Button
          variant="quiet"
          className="text-sourdine"
          onClick={onDismiss}
          data-testid="goal-reflection-dismiss"
        >
          {t("progression.goals.reflection.dismiss")}
        </Button>
      </div>
    </Card>
  );
}

/** « Ta réflexion », with its title as soon as there is a word, or a cursor. */
function Reflection({ goal: { id, reflection } }: { goal: Goal }) {
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <section
        aria-labelledby="goal-reflection-title"
        className="flex flex-col gap-1 not-has-[[data-field]]:hidden"
        data-testid="goal-reflection"
      >
        <h2 id="goal-reflection-title" className="text-base">
          {t("progression.goals.reflection.title")}
        </h2>
        <DirectText
          field="reflection"
          name={t("edit.name.reflection")}
          value={reflection}
          rules={TEXT_RULES.goal.reflection!}
          className="font-voice text-[1.0625rem] leading-[1.45]"
          placeholder={t("progression.goals.reflection.placeholder")}
          edit={(value) => goalEdit(id, () => ({ reflection: value }))}
          messages={{
            changed: t("edit.saved.reflection"),
            added: t("edit.added.reflection"),
            removed: t("edit.removed.reflection"),
            tooLong: t("progression.goals.error.reflectionTooLong"),
          }}
          frame={(text) => <div className="border-l-3 border-souvenir pl-3">{text}</div>}
        />
      </section>
      <UnfinishedOffer field="reflection" />
    </>
  );
}

/**
 * Deleted, or never there. « Restaurer » shows when it was deleted from somewhere else, or when
 * words were left in it (028 US4); after « Supprimer » here, the toast has « Annuler ».
 */
function GoneGoal({
  id,
  exists,
  removedHere,
  removedElsewhere,
}: {
  id: string;
  exists: boolean;
  removedHere: boolean;
  removedElsewhere: boolean;
}) {
  const { toastVisible } = useUndoDelete();
  const wordsLeft = useWordsLeft({ kind: "goal", id });
  const restorable = exists && (removedElsewhere || wordsLeft === true);

  return (
    <main className={MAIN}>
      <DetailBackLink href={LIST_HREF} label={t("progression.tab.goals")} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="goal-gone">
          {removedHere && toastVisible
            ? t("progression.goals.detail.deleted")
            : t(restorable ? "edit.gone" : "progression.goals.error.notFound")}
        </p>
        {restorable ? <GoneRestore owner={{ kind: "goal", id }} /> : null}
        <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("progression.goals.detail.backToList")}
        </Link>
      </div>
    </main>
  );
}
