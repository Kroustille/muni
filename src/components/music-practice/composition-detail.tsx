"use client";

import { ChevronDown, Ellipsis } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import type {
  CompositionPatch,
  MusicCompositionUseCases,
  RestorableCompositionFields,
} from "@/application/music-practice/composition";
import { getItemUseCases, getMusicCompositionUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { IconButton } from "@/components/ui/IconButton";
import { TextField } from "@/components/ui/TextField";
import type { Item } from "@/domain/item";
import type { MusicComposition } from "@/domain/music-composition";
import { lastSessionDay } from "@/domain/music-practice/composition-rules";
import {
  COMPOSITION_STAGES,
  compositionState,
  isReleasePlanned,
  nextStage,
  type CompositionStage,
} from "@/domain/music-practice/composition-stage";
import {
  compareSessionHistory,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatDurationFr } from "@/i18n/format";
import { formatTrackLabel, TrackLinkPicker } from "@/components/music-practice/track-link-picker";
import { CompositionChecklist, progressText } from "./composition-checklist";
import {
  COMPOSITIONS_HREF,
  fill,
  lifeStatusLabel,
  stageLabel,
  whenLabel,
} from "./composition-format";
import {
  AddItemSheet,
  CompositionMenuSheet,
  DaySheet,
  ReleaseSheet,
  TextSheet,
  menuActions,
  type CompositionMenuAction,
} from "./composition-page-sheets";
import { useCompositionSessions } from "./composition-sessions";
import { CompositionStepper } from "./composition-stepper";
import { useCompositionData } from "./use-compositions";

type OpenSheet =
  | { kind: "menu" }
  | { kind: "release" }
  | { kind: "addItem"; stage: CompositionStage }
  | { kind: "rename" }
  | { kind: "finishedAt" }
  | null;

/** Fields an undo writes back; a legacy `idea` status comes back as « En cours » at « Idée ». */
const RESTORABLE = [
  "title",
  "status",
  "finishedAt",
  "stage",
  "releasedOn",
  "checklist",
  "nextObjective",
  "focusPinnedAt",
] as const;

export function previousValues(
  before: MusicComposition,
  after: MusicComposition,
): RestorableCompositionFields {
  const fields: Record<string, unknown> = {};
  for (const key of RESTORABLE) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) fields[key] = before[key];
  }
  if (fields.status === "idea") {
    fields.status = "in_progress";
    if (before.stage === null) fields.stage = "idea";
  }
  return fields as RestorableCompositionFields;
}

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

const blankAsNull = (value: string) => (value.trim() === "" ? null : value.trim());

/** Genre, tempo, mood, notes, link and linked tracks (012 fields), saved on blur. */
function CompositionDetails({ composition }: { composition: MusicComposition }) {
  const [tracks, setTracks] = useState<Item[]>([]);
  useEffect(() => {
    void getItemUseCases().then(async (items) => setTracks(await items.listItems("music_track")));
  }, []);
  const save = async (patch: CompositionPatch) => {
    const uc = await getMusicCompositionUseCases();
    await uc.updateComposition(composition.id, patch);
  };
  const linkedIds = composition.linkedTrackIds ?? [];
  return (
    <div className="flex flex-col gap-3">
      <TextField
        label={t("musicPractice.composition.field.genreStyle")}
        defaultValue={composition.genreStyle ?? ""}
        onBlur={(event) => void save({ genreStyle: blankAsNull(event.target.value) })}
        className="text-base"
        data-testid="composition-genre"
      />
      <TextField
        label={t("musicPractice.composition.field.tempoBpm")}
        inputMode="numeric"
        defaultValue={composition.tempoBpm ?? ""}
        onBlur={(event) => {
          const value = Number.parseInt(event.target.value, 10);
          void save({ tempoBpm: Number.isFinite(value) && value > 0 ? value : null });
        }}
        className="text-base"
        data-testid="composition-tempo"
      />
      <TextField
        label={t("musicPractice.composition.field.mood")}
        defaultValue={composition.mood ?? ""}
        onBlur={(event) => void save({ mood: blankAsNull(event.target.value) })}
        className="text-base"
        data-testid="composition-mood"
      />
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">{t("field.notes")}</span>
        <textarea
          defaultValue={composition.notes ?? ""}
          onBlur={(event) => void save({ notes: blankAsNull(event.target.value) })}
          rows={3}
          className="rounded-lg border border-border bg-background px-3 py-2 text-base text-foreground"
          data-testid="composition-notes"
        />
      </label>
      <TextField
        label={t("musicPractice.composition.field.externalUrl")}
        type="url"
        defaultValue={composition.externalUrl ?? ""}
        onBlur={(event) => void save({ externalUrl: blankAsNull(event.target.value) })}
        className="text-base"
        data-testid="composition-link"
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm text-muted">{t("musicPractice.linkedTracks")}</span>
        {linkedIds.map((trackId) => (
          <div key={trackId} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">
              {formatTrackLabel(tracks.find((row) => row.id === trackId))}
            </span>
            <Button
              variant="quiet"
              size="sm"
              onClick={() =>
                void save({ linkedTrackIds: linkedIds.filter((other) => other !== trackId) })
              }
            >
              {t("musicPractice.trackLink.clear")}
            </Button>
          </div>
        ))}
        <TrackLinkPicker
          value={null}
          tracks={tracks}
          onChange={(trackId) => {
            if (trackId === null || linkedIds.includes(trackId)) return;
            void save({ linkedTrackIds: [...linkedIds, trackId] });
          }}
          testId="composition-track-picker"
        />
      </div>
    </div>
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
 * the current stage, « Étape suivante », sessions, every stage and the 012 details; status, pin,
 * rename and delete in « ⋯ ». Every change has its « Annuler ».
 */
export function CompositionDetail({ id }: { id: string }) {
  const { ready, today, compositions, sessions, storedSessions } = useCompositionData();
  if (!ready) return <div aria-busy="true" className="min-h-40" />;

  const composition = compositions.find((row) => row.id === id);
  if (composition === undefined || composition.deletedAt !== null) {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid="composition-gone">
            {t("musicPractice.composition.notFound")}
          </p>
          <Link href={COMPOSITIONS_HREF} className={buttonClasses({ variant: "secondary" })}>
            {t("musicPractice.tabs.compositions")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CompositionPage
      composition={composition}
      sessions={sessions
        .filter((session) => session.compositionId === id)
        .sort(compareSessionHistory)}
      storedSessions={storedSessions}
      compositions={compositions}
      today={today}
    />
  );
}

function CompositionPage({
  composition: current,
  sessions: own,
  storedSessions,
  compositions,
  today,
}: {
  composition: MusicComposition;
  sessions: CompositionSessionView[];
  storedSessions: CompositionSession[];
  compositions: MusicComposition[];
  today: string;
}) {
  const id = current.id;
  const { showUndo } = useUndoDelete();
  const router = useRouter();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const { stage, status } = compositionState(current, own.length > 0);
  const sessionUi = useCompositionSessions({
    composition: current,
    sessions: own,
    storedSessions,
    compositions,
    today,
    stage,
  });
  const pinned = current.focusPinnedAt !== null;
  const lastSession = lastSessionDay(current, own);
  const following = stage === "mastering" || stage === "released" ? null : nextStage(stage);
  const title = current.title;

  /** Runs a write, then its toast, whose « Annuler » writes the previous values back. */
  async function change(
    message: string,
    write: (uc: MusicCompositionUseCases) => Promise<MusicComposition>,
  ) {
    const uc = await getMusicCompositionUseCases();
    const after = await write(uc);
    const previous = previousValues(current, after);
    showUndo({
      message,
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        if (Object.keys(previous).length > 0) await uc.restoreFields(id, previous);
      },
    });
  }

  function pickStage(value: CompositionStage) {
    if (value === "released") {
      setSheet({ kind: "release" });
      return;
    }
    if (value === stage) return;
    void change(fill(t("musicPractice.stage.changed"), { stage: stageLabel(value) }), (uc) =>
      uc.setStage(id, value),
    );
  }

  const toggle = (key: string) =>
    void getMusicCompositionUseCases().then((uc) => uc.toggleChecklistItem(id, key));
  const removeItem = (ownId: string) =>
    void change(t("musicPractice.checklist.removed"), (uc) => uc.removeOwnItem(id, ownId));

  async function act(action: CompositionMenuAction) {
    switch (action) {
      case "pin": {
        const uc = await getMusicCompositionUseCases();
        const { previous } = await uc.pin(id);
        showUndo({
          message: t("musicPractice.composition.toast.pinned"),
          actionLabel: t("action.cancel"),
          onUndo: () => uc.restorePins(previous),
        });
        return;
      }
      case "unpin":
        return change(t("musicPractice.composition.toast.unpinned"), (uc) => uc.unpin(id));
      case "pause":
        return change(fill(t("musicPractice.composition.toast.paused"), { title }), (uc) =>
          uc.setStatus(id, "paused"),
        );
      case "resume":
      case "reopen":
      case "unarchive":
        return change(fill(t("musicPractice.composition.toast.resumed"), { title }), (uc) =>
          uc.setStatus(id, "in_progress"),
        );
      case "finish":
        return change(fill(t("musicPractice.composition.toast.finished"), { title }), (uc) =>
          uc.setStatus(id, "finished"),
        );
      case "archive":
        return change(fill(t("musicPractice.composition.toast.archived"), { title }), (uc) =>
          uc.setStatus(id, "archived"),
        );
      case "rename":
        setSheet({ kind: "rename" });
        return;
      case "delete": {
        const uc = await getMusicCompositionUseCases();
        await uc.deleteComposition(id);
        showUndo({
          message: fill(t("musicPractice.composition.toast.deleted"), { title }),
          actionLabel: t("action.cancel"),
          onUndo: async () => {
            await uc.restoreComposition(id);
          },
        });
        router.push(COMPOSITIONS_HREF);
        return;
      }
    }
  }

  let statusLine: string;
  if (status === "finished" && stage === "released" && current.releasedOn !== null) {
    statusLine = fill(
      t(
        isReleasePlanned(current.releasedOn, today)
          ? "musicPractice.release.planned"
          : "musicPractice.release.meta",
      ),
      { date: formatCalendarDateFr(current.releasedOn, today) },
    );
  } else if (status === "finished" && current.finishedAt !== null) {
    statusLine = fill(t("musicPractice.finished.meta"), {
      date: formatCalendarDateFr(current.finishedAt, today),
    });
  } else if (lastSession !== null) {
    statusLine = fill(t("musicPractice.composition.headerMeta"), {
      status: lifeStatusLabel(status),
      when: whenLabel(lastSession, today),
    });
  } else {
    statusLine = lifeStatusLabel(status);
  }

  const byStage = minutesByStage(own);

  return (
    <div className="flex flex-col gap-5" data-testid="composition-detail">
      <div className="flex items-center justify-between gap-3">
        {back}
        <IconButton
          label={t("musicPractice.composition.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setSheet({ kind: "menu" })}
          data-testid="composition-menu"
        />
      </div>

      <header className="flex flex-col gap-1">
        <h1
          className="text-[1.625rem] leading-[1.15] font-extrabold tracking-[-0.01em] break-words"
          data-testid="composition-title"
        >
          {title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-1 text-sm text-sourdine">
          <span data-testid="composition-status">{statusLine}</span>
          {status === "finished" && stage !== "released" ? (
            <button
              type="button"
              onClick={() => setSheet({ kind: "finishedAt" })}
              className="-my-2 inline-flex min-h-11 items-center rounded-control px-1 font-semibold text-plume hover:bg-plume-pale"
              data-testid="composition-finished-edit"
            >
              {t("action.edit")}
            </button>
          ) : null}
        </p>
      </header>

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
          <CompositionChecklist
            checklist={current.checklist}
            stage={stage}
            onToggle={toggle}
            onRemove={removeItem}
            onAdd={() => setSheet({ kind: "addItem", stage })}
          />
        ) : null}
        {stage === null || following !== null ? (
          <Button
            variant="secondary"
            className="w-fit"
            onClick={() => pickStage(following ?? "idea")}
            data-testid="composition-next-stage"
          >
            {stage === null
              ? t("musicPractice.stage.startAtIdea")
              : fill(t("musicPractice.stage.next"), { stage: stageLabel(following!) })}
          </Button>
        ) : null}
      </section>

      {sessionUi.area}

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

      <Disclosure label={t("musicPractice.composition.details")} testId="composition-details">
        <CompositionDetails composition={current} />
      </Disclosure>

      {sessionUi.sheets}
      <CompositionMenuSheet
        open={sheet?.kind === "menu"}
        title={title}
        actions={menuActions(status, pinned)}
        onAction={(action) => void act(action)}
        onClose={() => setSheet(null)}
      />
      {sheet?.kind === "release" ? (
        <ReleaseSheet
          open
          today={today}
          onClose={() => setSheet(null)}
          onSave={(releasedOn) => {
            setSheet(null);
            void change(
              fill(t("musicPractice.stage.changed"), { stage: stageLabel("released") }),
              (uc) => uc.release(id, { releasedOn }),
            );
          }}
        />
      ) : null}
      <AddItemSheet
        stage={sheet?.kind === "addItem" ? sheet.stage : null}
        onClose={() => setSheet(null)}
        onSave={(itemStage, label) => {
          setSheet(null);
          void change(
            t("musicPractice.checklist.added"),
            async (uc) => (await uc.addOwnItem(id, itemStage, label)).composition,
          );
        }}
      />
      {sheet?.kind === "rename" ? (
        <TextSheet
          open
          title={t("musicPractice.composition.renameTitle")}
          label={t("field.title")}
          initial={title}
          maxLength={200}
          testId="composition-rename-sheet"
          onClose={() => setSheet(null)}
          onSave={(value) => {
            if (value.trim() === "") return;
            setSheet(null);
            void getMusicCompositionUseCases().then((uc) =>
              uc.updateComposition(id, { title: value }),
            );
          }}
        />
      ) : null}
      {sheet?.kind === "finishedAt" ? (
        <DaySheet
          open
          title={t("musicPractice.finishedAt")}
          initial={current.finishedAt ?? today}
          today={today}
          testId="composition-finished-sheet"
          onClose={() => setSheet(null)}
          onSave={(day) => {
            setSheet(null);
            void getMusicCompositionUseCases().then((uc) => uc.setFinishedAt(id, day));
          }}
        />
      ) : null}
    </div>
  );
}
