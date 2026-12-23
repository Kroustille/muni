"use client";

import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { HistoryDay } from "@/application/code-projects/history";
import { dayNoteEdit } from "@/application/direct-edit/project-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { recoverOnce } from "@/components/direct-edit/found-words";
import { getOpenField } from "@/components/direct-edit/open-field";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { Button } from "@/components/ui/Button";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import { projectDayId, projectDayOf } from "@/domain/project-day";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { historyDayLabel } from "./code-projects-format";

const NOTE = "note";

export type ProjectDayEntryProps = {
  projectId: string;
  day: HistoryDay;
  today: string;
  /** No longer one of the project's days: removed, or its idea was opened again. */
  gone: boolean;
  /** Its note is being typed: it stays on screen until it is left. */
  held: boolean;
  /** Words typed in it are still on the device: they are offered under it. */
  wordsLeft: boolean;
  /** Opens its note from elsewhere on the page; null when it goes. */
  onOpener(day: string, open: (() => void) | null): void;
  onHeld(day: string, held: boolean): void;
  /** Removed with the keyboard: the focus it had must go somewhere. */
  onRemovedByKey(): void;
};

/**
 * A day of « Tes avancées » (020 FR-014): its date, its note, edited where it is read (028 FR-042),
 * and the ideas realized on it (024 FR-016). It is its own thing, with its own undo.
 */
export function ProjectDayEntry(props: ProjectDayEntryProps) {
  const { projectId, day, gone, held } = props;
  return (
    <li
      // A day that went shows only the words left in it, until they are taken or forgotten.
      className={`border-b border-trait last:border-b-0 ${
        gone && !held ? "hidden has-[[data-testid=edit-found]]:block" : ""
      }`}
      data-testid="project-day"
      data-day={day.progressOn}
    >
      <DirectEditScope
        owner={{ kind: "code_progress", id: projectDayId(projectId, day.progressOn) }}
      >
        <DayNote {...props} />
      </DirectEditScope>
      {day.ideas.length > 0 ? <DayIdeas ideas={day.ideas} /> : null}
    </li>
  );
}

function DayNote({
  projectId,
  day: { progressOn: day, note, progress },
  today,
  gone,
  held,
  wordsLeft,
  onOpener,
  onHeld,
  onRemovedByKey,
}: ProjectDayEntryProps) {
  const { owner, openField, open, show } = useDirectEdit();
  const [removeFailed, setRemoveFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const editing = openField !== null;
  const recorded = progress !== null;
  const recordedAtOpening = useRef(recorded);
  if (!editing) recordedAtOpening.current = recorded;
  const date = formatCalendarDateFr(day, today);

  useLayoutEffect(() => {
    if (!editing) return;
    onHeld(day, true);
    return () => onHeld(day, false);
  }, [day, editing, onHeld]);

  useLayoutEffect(() => {
    onOpener(day, () => {
      open(NOTE);
      rootRef.current?.scrollIntoView({ block: "center" });
    });
    return () => onOpener(day, null);
  }, [day, onOpener, open]);

  const remove = async () => {
    const byKey = document.activeElement?.matches("[data-testid=project-day-remove]") ?? false;
    setRemoveFailed(false);
    // What was typed is saved first: the day comes back with it.
    const left = await getOpenField()?.leave();
    if (left?.kind === "kept") return;
    try {
      show(await (await getDirectEdits()).remove(owner), t("codeProjects.toast.removed"));
      if (byKey) onRemovedByKey();
    } catch (error) {
      setRemoveFailed(!(error instanceof EditTargetGoneError));
    }
  };

  return (
    <div
      ref={rootRef}
      className="flex min-h-12 flex-col justify-center py-1"
      data-testid="project-day-row"
      data-day={day}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="font-semibold text-encre first-letter:uppercase">
          {historyDayLabel(day, today)}
        </p>
        {note === null && !editing && !gone ? (
          <Button
            variant="quiet"
            size="sm"
            className="-mx-3"
            aria-label={t("codeProjects.page.addNoteFor", { date })}
            onClick={() => open(NOTE)}
            data-testid="project-day-add-note"
            data-add={NOTE}
          >
            {t("codeProjects.page.addNote")}
          </Button>
        ) : null}
      </div>
      {gone && !held ? <p className="text-sm text-sourdine">{t("codeProjects.day.gone")}</p> : null}
      {/* Its ring, once open, stays clear of the date. */}
      <div className="mt-1 empty:hidden">
        <DirectText
          field={NOTE}
          name={t("edit.name.dayNote", { date })}
          value={note}
          rules={TEXT_RULES.code_progress.note!}
          className="font-voice text-[1.0625rem] leading-[1.45] italic"
          placeholder={t("codeProjects.note.placeholder")}
          edit={(value) =>
            dayNoteEdit({ projectId, day, recorded: recordedAtOpening.current }, value)
          }
          messages={{
            changed: t("edit.saved.dayNote"),
            added: t("edit.added.dayNote"),
            removed: t("edit.removed.dayNote"),
            tooLong: t("codeProjects.note.tooLong"),
            gone: t("codeProjects.day.gone"),
          }}
          beside={
            recorded && !gone ? (
              <Button
                variant="quiet"
                size="sm"
                className="-ml-3 text-sourdine!"
                onClick={() => void remove()}
                data-testid="project-day-remove"
              >
                {t("codeProjects.day.remove")}
              </Button>
            ) : undefined
          }
        />
      </div>
      {wordsLeft ? <UnfinishedOffer field={NOTE} /> : null}
      {removeFailed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </div>
  );
}

type Days = ReadonlySet<string>;

/**
 * The days of the project whose note has words left by a crash or a refusal (028 US4), asked once,
 * when the page opens; null until then.
 */
export function useDaysWithWordsLeft(projectId: string): Days | null {
  const [days, setDays] = useState<Days | null>(null);
  useEffect(() => {
    let gone = false;
    setDays(null);
    void recoverOnce()
      .then(() => getUnfinishedTexts().leftovers())
      .then((copies) => {
        if (gone) return;
        const named = copies
          .filter(({ owner, text }) => owner.kind === "code_progress" && text.trim() !== "")
          .map(({ owner }) => projectDayOf(owner.id))
          .filter((day) => day?.projectId === projectId);
        setDays(new Set(named.map((day) => day!.day)));
      });
    return () => {
      gone = true;
    };
  }, [projectId]);
  return days;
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
