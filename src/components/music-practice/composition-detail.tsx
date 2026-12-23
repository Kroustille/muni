"use client";

import { ChevronDown, Ellipsis } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import {
  checklistItemEdit,
  compositionEdit,
  finishedAtEdit,
  ownItemEdit,
  ownItemRemovalEdit,
  releaseEdit,
  stageEdit,
  statusEdit,
} from "@/application/direct-edit/composition-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { getDirectEdits, getMusicCompositionUseCases } from "@/composition/client";
import { AddLine } from "@/components/direct-edit/add-line";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { IconButton } from "@/components/ui/IconButton";
import type { MusicComposition } from "@/domain/music-composition";
import { addDays } from "@/domain/music-practice/composition-day";
import { lastSessionDay } from "@/domain/music-practice/composition-rules";
import {
  COMPOSITION_STAGES,
  compositionState,
  isReleasePlanned,
  nextStage,
  RELEASE_MAX_DAYS_AHEAD,
  type CompositionStage,
  type LifeStatus,
} from "@/domain/music-practice/composition-stage";
import {
  compareSessionHistory,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatDurationFr } from "@/i18n/format";
import { CompositionChecklist, progressText } from "./composition-checklist";
import { COMPOSITIONS_HREF, lifeStatusLabel, stageLabel, whenLabel } from "./composition-format";
import {
  AddItemSheet,
  CompositionMenuSheet,
  menuActions,
  type CompositionMenuAction,
} from "./composition-page-sheets";
import { useCompositionSessions } from "./composition-sessions";
import { CompositionSettings, CompositionWords, emptyFields } from "./composition-settings";
import { CompositionStepper } from "./composition-stepper";
import { LinkedTracks, TracksSheet, useLibraryTracks } from "./composition-tracks";
import { useCompositionData } from "./use-compositions";

type OpenSheet =
  | { kind: "menu" }
  | { kind: "releasedOn" }
  | { kind: "finishedAt" }
  | { kind: "tracks" }
  | { kind: "addItem"; stage: CompositionStage }
  | null;

const DISCLOSURE =
  "surtitre -ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 transition-colors duration-150 hover:bg-brume";

function Disclosure({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-2" data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${testId}-body`}
        onClick={() => setOpen((value) => !value)}
        className={DISCLOSURE}
        data-testid={`${testId}-toggle`}
      >
        {label}
        <ChevronDown
          className={`size-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          strokeWidth={2}
          aria-hidden
        />
      </button>
      {open ? (
        <div id={`${testId}-body`} className="flex flex-col gap-4">
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** Minutes of sessions per stage (« Toutes les étapes »). */
function minutesByStage(
  sessions: readonly CompositionSessionView[],
): Map<CompositionStage, number> {
  const minutes = new Map<CompositionStage, number>();
  for (const session of sessions) {
    if (session.stage === null || session.durationMinutes === null) continue;
    minutes.set(session.stage, (minutes.get(session.stage) ?? 0) + session.durationMinutes);
  }
  return minutes;
}

const back = (
  <DetailBackLink href={COMPOSITIONS_HREF} label={t("musicPractice.tabs.compositions")} />
);

/**
 * A composition (022 US1–US2, ui-routes § Composition page): the stage stepper, the checklist of
 * the current stage, « Étape suivante » and the sessions; read, and edited where it is read (028).
 * Status, pin and delete in « ⋯ ». Every change has its « Annuler ».
 */
export function CompositionDetail({ id }: { id: string }) {
  return (
    <DirectEditScope key={id} owner={{ kind: "composition", id }}>
      <CompositionView id={id} />
    </DirectEditScope>
  );
}

function CompositionView({ id }: { id: string }) {
  const { ready, today, compositions, sessions, storedSessions } = useCompositionData();
  const stored = compositions.find((row) => row.id === id);
  const { shown, removedHere, removedElsewhere, setRemovedHere } = useLastLive(stored);
  // The sessions of a deleted composition aren't read: those it had stay with it on screen.
  const live = stored !== undefined && stored.deletedAt === null;
  const lastOwn = useRef<CompositionSessionView[]>([]);
  if (live) {
    lastOwn.current = sessions
      .filter((session) => session.compositionId === id)
      .sort(compareSessionHistory);
  }

  if (!ready) return <main aria-busy="true" className="min-h-40" />;
  if (shown === null) {
    return (
      <GoneComposition
        id={id}
        exists={stored !== undefined}
        removedHere={removedHere}
        removedElsewhere={removedElsewhere}
      />
    );
  }
  return (
    <LiveComposition
      composition={shown}
      sessions={lastOwn.current}
      storedSessions={storedSessions}
      compositions={compositions}
      today={today}
      onRemoved={setRemovedHere}
    />
  );
}

function LiveComposition({
  composition: current,
  sessions: own,
  storedSessions,
  compositions,
  today,
  onRemoved,
}: {
  composition: MusicComposition;
  sessions: CompositionSessionView[];
  storedSessions: CompositionSession[];
  compositions: MusicComposition[];
  today: string;
  onRemoved(removed: boolean): void;
}) {
  const { id, title } = current;
  const { owner, open, save, show } = useDirectEdit();
  const { showUndo } = useUndoDelete();
  const router = useRouter();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [failed, setFailed] = useState(false);
  const closeSheet = () => setSheet(null);
  const { stage, status } = compositionState(current, own.length > 0);
  const sessionUi = useCompositionSessions({
    composition: current,
    sessions: own,
    storedSessions,
    compositions,
    today,
    stage,
  });
  const tracks = useLibraryTracks(sheet?.kind === "tracks");
  const linkedIds = current.linkedTrackIds ?? [];
  const pinned = current.focusPinnedAt !== null;
  const following = stage === "mastering" || stage === "released" ? null : nextStage(stage);

  function pickStage(value: CompositionStage) {
    if (value === "released") setSheet({ kind: "releasedOn" });
    else if (value !== stage) {
      void save(
        stageEdit(id, value),
        t("musicPractice.stage.changed", { stage: stageLabel(value) }),
      );
    }
  }
  // The same tap undoes it: no toast (028 FR-022).
  const toggle = (key: string) => void save(checklistItemEdit(id, key), null);
  const removeItem = (ownId: string) =>
    void save(ownItemRemovalEdit(id, ownId), t("musicPractice.checklist.removed"));
  const setStatus = (value: LifeStatus, message: string) => save(statusEdit(id, value), message);

  async function pin() {
    const uc = await getMusicCompositionUseCases();
    const { previous } = await uc.pin(id);
    showUndo({
      message: t("musicPractice.composition.toast.pinned"),
      actionLabel: t("action.cancel"),
      onUndo: () => uc.restorePins(previous),
    });
  }

  async function remove() {
    onRemoved(true);
    try {
      const undo = await (await getDirectEdits()).remove(owner);
      show(undo, t("musicPractice.composition.toast.deleted", { title }));
      router.push(COMPOSITIONS_HREF);
    } catch (error) {
      onRemoved(false);
      if (!(error instanceof EditTargetGoneError)) throw error;
    }
  }

  async function act(action: CompositionMenuAction) {
    switch (action) {
      case "pin":
        return pin();
      case "unpin":
        return save(
          compositionEdit(id, () => ({ focusPinnedAt: null })),
          t("musicPractice.composition.toast.unpinned"),
        );
      case "pause":
        return setStatus("paused", t("musicPractice.composition.toast.paused", { title }));
      case "resume":
      case "reopen":
      case "unarchive":
        return setStatus("in_progress", t("musicPractice.composition.toast.resumed", { title }));
      case "finish":
        return setStatus("finished", t("musicPractice.composition.toast.finished", { title }));
      case "archive":
        return setStatus("archived", t("musicPractice.composition.toast.archived", { title }));
      case "delete":
        return remove();
    }
  }
  const run = (action: CompositionMenuAction) => {
    setFailed(false);
    act(action).catch(() => setFailed(true));
  };

  const byStage = minutesByStage(own);

  return (
    <main className="flex flex-col gap-5" data-testid="composition-detail" data-editing="direct">
      <div className="flex items-center justify-between gap-3">
        {back}
        <IconButton
          label={t("musicPractice.composition.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setSheet({ kind: "menu" })}
          data-testid="composition-menu"
        />
      </div>

      {/* With a keyboard, « Modifier le titre » shows above it: it has room under « ⋯ ». */}
      <header className="flex flex-col [@media(hover:hover)]:pt-6">
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={title}
          rules={TEXT_RULES.composition.title!}
          className="text-[1.625rem] leading-[1.15] font-extrabold tracking-[-0.01em]"
          edit={(value) => compositionEdit(id, () => ({ title: value ?? "" }))}
          messages={{
            changed: t("edit.saved.title"),
            tooLong: t("memories.error.titleTooLong"),
          }}
          frame={(words) => <div data-testid="composition-title">{words}</div>}
        />
        <UnfinishedOffer field="title" />
        <StatusLine
          composition={current}
          status={status}
          stage={stage}
          lastSession={lastSessionDay(current, own)}
          today={today}
          onOpen={(field) => setSheet({ kind: field })}
        />
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </header>

      <EditHint />

      {sessionUi.running}

      <section className="flex flex-col gap-2" data-testid="composition-stage">
        <CompositionStepper stage={stage} onPick={pickStage} />
        {stage === null ? (
          <p className="text-sm text-sourdine" data-testid="composition-stage-hint">
            {t("musicPractice.stage.pickHint")}
          </p>
        ) : stage === "released" ? null : (
          // « Sorti » has no checklist and the header already reads « Sorti le … ».
          <h2 className="surtitre mt-2" data-testid="composition-stage-heading">
            {`${stageLabel(stage)} · ${progressText(current.checklist, stage)}`}
          </h2>
        )}
        {stage !== null ? (
          <div data-field="checklist" data-pattern="toggle" className="empty:hidden">
            <CompositionChecklist
              checklist={current.checklist}
              stage={stage}
              onToggle={toggle}
              onRemove={removeItem}
              onAdd={() => setSheet({ kind: "addItem", stage })}
            />
          </div>
        ) : null}
        {stage === null || following !== null ? (
          <Button
            variant="secondary"
            className="w-fit max-w-full [overflow-wrap:anywhere]"
            onClick={() => pickStage(following ?? "idea")}
            data-testid="composition-next-stage"
          >
            {stage === null
              ? t("musicPractice.stage.startAtIdea")
              : t("musicPractice.stage.next", { stage: stageLabel(following!) })}
          </Button>
        ) : null}
      </section>

      {sessionUi.start}

      <CompositionWords composition={current} />
      <CompositionSettings
        composition={current}
        tracks={
          linkedIds.length === 0 || tracks === null ? null : (
            <LinkedTracks
              ids={linkedIds}
              tracks={tracks}
              onChange={() => setSheet({ kind: "tracks" })}
            />
          )
        }
      />
      <AddLine
        fields={emptyFields(current, (field) =>
          field === "linkedTrackIds" ? setSheet({ kind: "tracks" }) : open(field),
        )}
      />

      {sessionUi.history}

      <Disclosure label={t("musicPractice.stage.all")} testId="composition-all-stages">
        {COMPOSITION_STAGES.filter((value) => value !== "released").map((value) => {
          const minutes = byStage.get(value) ?? 0;
          return (
            <div
              key={value}
              className="flex flex-col gap-1"
              data-testid={`composition-all-${value}`}
            >
              <h3 className="text-sm font-semibold text-encre">
                {stageLabel(value)}
                <span className="font-normal text-sourdine">
                  {` · ${progressText(current.checklist, value)}`}
                  {minutes > 0 ? ` · ${formatDurationFr(minutes)}` : ""}
                </span>
              </h3>
              <CompositionChecklist
                checklist={current.checklist}
                stage={value}
                testIdPrefix={`composition-all-check-${value}`}
                onToggle={toggle}
                onRemove={removeItem}
                onAdd={() => setSheet({ kind: "addItem", stage: value })}
              />
            </div>
          );
        })}
      </Disclosure>

      {sessionUi.sheets}
      <CompositionMenuSheet
        open={sheet?.kind === "menu"}
        title={title}
        actions={menuActions(status, pinned)}
        onAction={run}
        onClose={closeSheet}
      />
      <CompositionDates
        composition={current}
        stage={stage}
        today={today}
        open={sheet?.kind === "releasedOn" || sheet?.kind === "finishedAt" ? sheet.kind : null}
        onClose={closeSheet}
      />
      <TracksSheet
        compositionId={id}
        ids={linkedIds}
        tracks={tracks ?? []}
        open={sheet?.kind === "tracks"}
        onClose={closeSheet}
      />
      <AddItemSheet
        stage={sheet?.kind === "addItem" ? sheet.stage : null}
        onClose={closeSheet}
        onSave={(itemStage, label) => {
          closeSheet();
          void save(
            ownItemEdit(id, { id: crypto.randomUUID(), stage: itemStage, label }),
            t("musicPractice.checklist.added"),
          );
        }}
      />
    </main>
  );
}

type DateField = "releasedOn" | "finishedAt";

/** « Sorti le … », « Terminée le … », whose day is touched to change it, or the life status. */
function StatusLine({
  composition,
  status,
  stage,
  lastSession,
  today,
  onOpen,
}: {
  composition: MusicComposition;
  status: LifeStatus;
  stage: CompositionStage | null;
  lastSession: string | null;
  today: string;
  onOpen(field: DateField): void;
}) {
  const { releasedOn, finishedAt } = composition;
  const dated = (field: DateField, day: string, said: string) => (
    <FieldRead
      field={field}
      pattern="date"
      name={t(`musicPractice.composition.edit.name.${field}`)}
      value={formatCalendarDateFr(day, today)}
      onOpen={() => onOpen(field)}
      className="text-sm text-sourdine"
    >
      <span data-testid="composition-status">{said}</span>
    </FieldRead>
  );
  if (status === "finished" && stage === "released" && releasedOn !== null) {
    const date = formatCalendarDateFr(releasedOn, today);
    const planned = isReleasePlanned(releasedOn, today);
    return dated(
      "releasedOn",
      releasedOn,
      t(planned ? "musicPractice.release.planned" : "musicPractice.release.meta", { date }),
    );
  }
  if (status === "finished" && finishedAt !== null) {
    const date = formatCalendarDateFr(finishedAt, today);
    return dated("finishedAt", finishedAt, t("musicPractice.finished.meta", { date }));
  }
  return (
    <p
      className="flex min-h-11 items-center text-sm text-sourdine"
      data-testid="composition-status"
    >
      {lastSession === null
        ? lifeStatusLabel(status)
        : t("musicPractice.composition.headerMeta", {
            status: lifeStatusLabel(status),
            when: whenLabel(lastSession, today),
          })}
    </p>
  );
}

/** « Date de sortie », which also makes the piece « Sorti », and « Date de fin » (028 FR-016). */
function CompositionDates({
  composition: { id, releasedOn, finishedAt },
  stage,
  today,
  open,
  onClose,
}: {
  composition: MusicComposition;
  stage: CompositionStage | null;
  today: string;
  open: DateField | null;
  onClose(): void;
}) {
  const { save } = useDirectEdit();
  const releaseFocus = useSheetFocus("releasedOn", releasedOn !== null);
  const finishFocus = useSheetFocus("finishedAt", finishedAt !== null);
  const released = stage === "released";
  return (
    <>
      <DateSheet
        open={open === "releasedOn"}
        onClose={() => {
          onClose();
          releaseFocus.closed();
        }}
        title={t("musicPractice.release.title")}
        value={releasedOn}
        today={today}
        max={addDays(today, RELEASE_MAX_DAYS_AHEAD)}
        tooLate={t("musicPractice.release.tooFar")}
        chips={["today", "yesterday"]}
        onPick={(day) =>
          void save(
            releaseEdit(id, day),
            released
              ? t("musicPractice.composition.edit.saved.releasedOn")
              : t("musicPractice.stage.changed", { stage: stageLabel("released") }),
          )
        }
        testId="release-sheet"
      />
      <DateSheet
        open={open === "finishedAt"}
        onClose={() => {
          onClose();
          finishFocus.closed();
        }}
        title={t("musicPractice.finishedAt")}
        value={finishedAt}
        today={today}
        chips={["today", "yesterday"]}
        onPick={(day) =>
          void save(finishedAtEdit(id, day), t("musicPractice.composition.edit.saved.finishedAt"))
        }
        testId="composition-finished-sheet"
      />
    </>
  );
}

/**
 * Deleted, or never there. « Restaurer » shows when it was deleted from somewhere else, or when
 * words were left in it (028 US4); after « Supprimer » here, the toast has « Annuler ».
 */
function GoneComposition({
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
  const wordsLeft = useWordsLeft({ kind: "composition", id });
  const restorable = exists && !removedHere && (removedElsewhere || wordsLeft === true);
  return (
    <main className="flex flex-col gap-6">
      {back}
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="composition-gone">
          {t(restorable ? "edit.gone" : "musicPractice.composition.notFound")}
        </p>
        {restorable ? <GoneRestore owner={{ kind: "composition", id }} /> : null}
        <Link href={COMPOSITIONS_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("musicPractice.tabs.compositions")}
        </Link>
      </div>
    </main>
  );
}
