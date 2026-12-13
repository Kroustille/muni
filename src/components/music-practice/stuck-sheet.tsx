"use client";

import { useId, useState } from "react";

import {
  COMPOSITION_APPROACHES,
  firstApproachIndex,
  nextApproachIndex,
  type CompositionApproach,
} from "@/domain/music-practice/composition-approaches";
import {
  SESSION_NOTE_MAX,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { t } from "@/i18n";
import { approachName, approachText } from "./composition-format";

/**
 * « Une approche à essayer » (022 US4, FR-052–FR-056): one approach at a time, the one after the
 * last tried first. « Autre approche » writes nothing; « J'essaie » and « Noter un essai » go
 * back to the page, which starts, records or logs.
 */
export function StuckSheet({
  open,
  sessions,
  onTry,
  onNote,
  onClose,
}: {
  open: boolean;
  /** This composition's sessions (the latest approach tried sets the first one shown). */
  sessions: readonly CompositionSessionView[];
  onTry: (approach: CompositionApproach) => void;
  onNote: (approach: CompositionApproach, note: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return <StuckForm sessions={sessions} onTry={onTry} onNote={onNote} onClose={onClose} />;
}

function StuckForm({
  sessions,
  onTry,
  onNote,
  onClose,
}: {
  sessions: readonly CompositionSessionView[];
  onTry: (approach: CompositionApproach) => void;
  onNote: (approach: CompositionApproach, note: string) => void;
  onClose: () => void;
}) {
  const noteId = useId();
  const [index, setIndex] = useState(() =>
    firstApproachIndex(sessions.filter((session) => !session.legacy)),
  );
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const approach = COMPOSITION_APPROACHES[index]!;
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("musicPractice.stuck.title")}
      testId="stuck-sheet"
      footer={
        <div className="flex flex-col gap-2">
          {noting ? (
            <Button
              fullWidth
              onClick={() => {
                if (note.trim() !== "") onNote(approach, note);
              }}
              data-testid="stuck-note-submit"
            >
              {t("action.save")}
            </Button>
          ) : (
            <Button fullWidth onClick={() => onTry(approach)} data-testid="stuck-try">
              {t("musicPractice.stuck.try")}
            </Button>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="quiet"
              onClick={() => {
                setIndex(nextApproachIndex(index));
                setNoting(false);
              }}
              data-testid="stuck-next"
            >
              {t("musicPractice.stuck.next")}
            </Button>
            {noting ? null : (
              <Button variant="quiet" onClick={() => setNoting(true)} data-testid="stuck-note">
                {t("musicPractice.stuck.note")}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex flex-col gap-1.5" data-testid={`stuck-approach-${approach}`}>
          <p className="text-[17px] font-semibold text-encre">{approachName(approach)}</p>
          <p className="text-[15px] leading-[1.5] text-encre">{approachText(approach)}</p>
          <p className="text-sm text-sourdine" data-testid="stuck-position">
            {t("musicPractice.stuck.position", { index: index + 1 })}
          </p>
        </div>
        {noting ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={noteId} className="text-sm text-sourdine">
              {t("musicPractice.session.note")}
            </label>
            <textarea
              id={noteId}
              value={note}
              rows={3}
              maxLength={SESSION_NOTE_MAX}
              placeholder={t("musicPractice.stuck.notePlaceholder")}
              onChange={(event) => setNote(event.target.value)}
              className="min-h-24 w-full rounded-control border border-controle bg-carte px-3 py-2 focus-visible:border-plume font-voice text-[17px] leading-[1.45] text-encre placeholder:font-sans placeholder:text-base placeholder:text-sourdine"
              data-testid="stuck-note-text"
            />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
