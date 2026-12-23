"use client";

import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  djSetEdit,
  djSetStatusEdit,
  lineTrackEdit,
  moveLineEdit,
  placeOf,
  playedOnEdit,
  removeLineEdit,
  setlistEdit,
  setlistLineOf,
  setlistLinesFit,
} from "@/application/direct-edit/set-piece-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { DetailBackLink } from "@/components/DetailBackLink";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import {
  DirectEditScope,
  giveFocusBack,
  useDirectEdit,
} from "@/components/direct-edit/direct-edit-scope";
import { DirectLines, type LineTools } from "@/components/direct-edit/direct-lines";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { lineField } from "@/components/direct-edit/typed-field-logic";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { Button } from "@/components/ui/Button";
import { QUIET_DELETE_CLASSES } from "@/components/ui/button-styles";
import { cardClasses } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { getDirectEdits, getDjSetUseCases } from "@/composition/client";
import type { DjSet, DjSetStatus, SetlistLine } from "@/domain/dj-set";
import type { Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, tPlural } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

import { GonePage } from "./gone-page";
import { djSetStatusLabel } from "./status-labels";
import { LinkedTrack, TrackLinkSheet } from "./track-link-picker";
import { trackMessage } from "./track-message";
import { useStoredPage } from "./use-stored-page";

const STATUSES: readonly DjSetStatus[] = ["planned", "performed", "cancelled"];
const back = () => ({ href: "/music-practice/dj-sets", label: t("musicPractice.tabs.djSets") });

const storedSets = async () => {
  const { getDjSet, subscribe } = await getDjSetUseCases();
  return { get: getDjSet, subscribe };
};

/** A DJ set (`/music-practice/dj-sets/[id]`, 012 US-B1): edited where it is read (028). */
export function DjSetDetail({ id }: { id: string }) {
  const { read, reload } = useStoredPage(storedSets, id);
  return (
    <DirectEditScope key={id} owner={{ kind: "dj_set", id }} onSaved={reload}>
      <SetPage stored={read?.row} tracks={read?.tracks ?? []} />
    </DirectEditScope>
  );
}

function SetPage({ stored, tracks }: { stored: DjSet | null | undefined; tracks: Item[] }) {
  const { owner } = useDirectEdit();
  const { shown, setRemovedHere } = useLastLive(stored);

  if (stored === undefined) return <main className="min-h-24" aria-busy="true" />;
  if (shown !== null) return <LiveSet djSet={shown} tracks={tracks} onRemoved={setRemovedHere} />;
  return (
    <GonePage
      owner={owner}
      exists={stored !== null}
      back={back()}
      message={t("musicPractice.dj.notFound")}
    />
  );
}

function LiveSet({
  djSet,
  tracks,
  onRemoved,
}: {
  djSet: DjSet;
  tracks: Item[];
  onRemoved(removed: boolean): void;
}) {
  const { owner, save, show } = useDirectEdit();
  const [today] = useState(() => localCalendarDate());
  const [dating, setDating] = useState(false);
  const [failed, setFailed] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);
  const dayFocus = useSheetFocus("playedOn", true);
  const { id, status, performedAt } = djSet;

  const setStatus = async (next: DjSetStatus) => {
    const pressed = document.activeElement;
    await save(djSetStatusEdit(id, next), t("edit.saved.status"));
    // « Marquer joué » and « Annuler le set » go once pressed: the status takes their focus.
    if (pressed instanceof HTMLButtonElement && !pressed.isConnected)
      statusRef.current?.querySelector("select")?.focus({ preventScroll: true });
  };
  const remove = async () => {
    setFailed(false);
    onRemoved(true);
    try {
      show(await (await getDirectEdits()).remove(owner), t("musicPractice.dj.deleted"));
    } catch (error) {
      onRemoved(false);
      setFailed(!(error instanceof EditTargetGoneError));
    }
  };
  const played = performedAt === null ? null : formatCalendarDateFr(performedAt, today);

  return (
    <main className="flex flex-col gap-4" data-editing="direct" data-testid="dj-set-detail">
      <DetailBackLink {...back()} />
      <header>
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={djSet.title}
          rules={TEXT_RULES.dj_set.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => djSetEdit(id, () => ({ title: value ?? "" }))}
          messages={{ changed: t("edit.saved.title"), tooLong: t("validation.titleTooLong") }}
        />
        <UnfinishedOffer field="title" />
      </header>

      <EditHint />

      <div className="flex flex-col gap-1">
        <div ref={statusRef} data-field="status" data-pattern="choice">
          <Select
            label={t("field.status")}
            value={status}
            onChange={(event) => void setStatus(event.target.value as DjSetStatus)}
            options={STATUSES.map((value) => ({ value, label: djSetStatusLabel(value) }))}
            className="w-full"
            data-testid="dj-set-status"
          />
        </div>
        {status === "performed" && played !== null ? (
          <FieldRead
            field="playedOn"
            pattern="date"
            name={t("musicPractice.dj.playedOnName")}
            value={played}
            onOpen={() => setDating(true)}
          >
            <p data-testid="dj-set-played-on">{t("musicPractice.dj.playedOn", { date: played })}</p>
          </FieldRead>
        ) : null}
      </div>

      {status === "cancelled" ? null : (
        <div className="flex flex-wrap gap-2">
          {status === "planned" ? (
            <Button
              variant="secondary"
              onClick={() => void setStatus("performed")}
              data-testid="dj-set-transition-performed"
            >
              {t("musicPractice.dj.markPerformed")}
            </Button>
          ) : null}
          <Button
            variant="quiet"
            className={status === "performed" ? "-ml-4" : ""}
            onClick={() => void setStatus("cancelled")}
            data-testid="dj-set-cancel"
          >
            {t("musicPractice.dj.cancel")}
          </Button>
        </div>
      )}

      <Setlist djSet={djSet} tracks={tracks} />

      <div>
        <button
          type="button"
          className={`-ml-3 ${QUIET_DELETE_CLASSES}`}
          onClick={() => void remove()}
          data-testid="dj-set-delete"
        >
          {t("action.delete")}
        </button>
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </div>

      <DateSheet
        open={dating && status === "performed"}
        onClose={() => {
          setDating(false);
          dayFocus.closed();
        }}
        title={t("edit.label.date")}
        value={performedAt}
        today={today}
        chips={["today", "yesterday"]}
        onPick={(day) => void save(playedOnEdit(id, day), t("edit.saved.date"))}
      />
    </main>
  );
}

/** Its lines, each with the track it names (012 US-B4); the arrows move one, as before 028. */
function Setlist({ djSet, tracks }: { djSet: DjSet; tracks: Item[] }) {
  const { apply, save, show } = useDirectEdit();
  const { id, setlist } = djSet;
  const [linking, setLinking] = useState<{ line: SetlistLine; at: number } | null>(null);
  const [linkingOpen, setLinkingOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const linked = linking && setlist[placeOf(setlist, linking.line.text, linking.at)];
  /** The line's own button: « Changer » may have come or gone. */
  const focus = useSheetFocus(lineField("setlist", linking?.at ?? 0, false), true);

  const arrow = (way: "up" | "down", at: number) =>
    listRef.current?.querySelector<HTMLButtonElement>(`[data-move="${way}:${at}"]`) ?? null;
  const move = async (line: SetlistLine, at: number, by: -1 | 1) => {
    // The same button, pressed again, moves it back or further: no toast (FR-022).
    if (!(await save(moveLineEdit(id, { line, at }, by), null))) return;
    const [way, other] = by === 1 ? (["down", "up"] as const) : (["up", "down"] as const);
    const next = [arrow(way, at + by), arrow(other, at + by)].find(
      (button) => button !== null && !button.disabled,
    );
    // The arrow follows its line, for whoever moves it with the keyboard.
    if (document.activeElement?.matches("[data-move]") || document.activeElement === document.body)
      next?.focus({ preventScroll: true });
  };
  const remove = async (line: SetlistLine, at: number) => {
    const removed = await save(
      removeLineEdit(id, { line, at }),
      t("musicPractice.setlist.removed"),
    );
    const add = listRef.current?.querySelector<HTMLElement>("[data-testid=edit-add-row]");
    if (removed && add && document.activeElement === document.body) giveFocusBack(add);
  };
  const openTrack = (line: SetlistLine, at: number) =>
    flushSync(() => {
      setLinking({ line, at });
      setLinkingOpen(true);
    });

  const under = (line: SetlistLine, at: number, { open, leaveFirst }: LineTools<SetlistLine>) => {
    const { trackId } = line;
    return (
      <>
        {trackId === undefined ? null : (
          <LinkedTrack
            field={`lineTrack:${at}`}
            name={t("musicPractice.track.nameOf", { line: line.text })}
            trackId={trackId}
            tracks={tracks}
            onChange={() => void leaveFirst((now) => openTrack(now, at))}
          />
        )}
        {open ? (
          <div className="-ml-3 flex flex-wrap items-center gap-x-2">
            {trackId === undefined ? (
              <Button
                variant="quiet"
                size="sm"
                onClick={() => void leaveFirst((now) => openTrack(now, at))}
                data-testid="dj-set-line-track-add"
              >
                <Plus className="size-4" strokeWidth={2} aria-hidden />
                {t("musicPractice.track.label")}
              </Button>
            ) : null}
            <Button
              variant="quiet"
              size="sm"
              className="text-sourdine!"
              onClick={() => void leaveFirst((now) => void remove(now, at), { drop: true })}
              data-testid="edit-remove"
            >
              {t("musicPractice.setlist.removeLine")}
            </Button>
          </div>
        ) : null}
      </>
    );
  };

  const beside = (line: SetlistLine, at: number) => (
    <div className="flex shrink-0 self-start">
      <IconButton
        label={t("musicPractice.setlist.moveUp", { line: line.text })}
        icon={<ArrowUp className="size-5" strokeWidth={1.75} />}
        disabled={at === 0}
        onClick={() => void move(line, at, -1)}
        data-move={`up:${at}`}
      />
      <IconButton
        label={t("musicPractice.setlist.moveDown", { line: line.text })}
        icon={<ArrowDown className="size-5" strokeWidth={1.75} />}
        disabled={at === setlist.length - 1}
        onClick={() => void move(line, at, 1)}
        data-move={`down:${at}`}
      />
    </div>
  );

  return (
    <section
      className={cardClasses({ className: "flex flex-col gap-1" })}
      aria-labelledby="dj-set-setlist-title"
    >
      <h2 id="dj-set-setlist-title" className="text-base">
        {t("musicPractice.setlist")}
      </h2>
      <div ref={listRef} data-testid="dj-set-setlist">
        <DirectLines
          field="setlist"
          name={t("musicPractice.setlist.name")}
          lines={setlist}
          ordered={false}
          columns={[
            {
              name: t("musicPractice.setlist.lineName"),
              text: ({ text }) => text,
              lines: "one",
            },
          ]}
          build={setlistLineOf}
          edit={(change) => setlistEdit(id, change)}
          refuse={(change) => (setlistLinesFit(change) ? null : t("musicPractice.setlist.tooLong"))}
          addLabel={t("musicPractice.setlist.addLine")}
          messages={{
            changed: t("musicPractice.setlist.saved"),
            added: t("musicPractice.setlist.added"),
            removed: t("musicPractice.setlist.removed"),
            several: (count) => tPlural("musicPractice.setlist.addedLines", count),
          }}
          beside={beside}
          under={under}
        />
      </div>
      <TrackLinkSheet
        open={linkingOpen}
        value={linked?.trackId ?? null}
        tracks={tracks}
        onPick={async (trackId) => {
          if (linking === null) return;
          const was = linked?.trackId ?? null;
          const undo = await apply(lineTrackEdit(id, linking, trackId));
          if (undo !== null) show(undo, trackMessage(was, trackId));
        }}
        onClose={() => {
          setLinkingOpen(false);
          focus.closed();
        }}
      />
    </section>
  );
}
