"use client";

import { useState } from "react";

import { pieceEdit, pieceTrackEdit } from "@/application/direct-edit/set-piece-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { getLearningPieceUseCases, getPracticeLogUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import type { LearningPiece, LearningPieceStatus } from "@/domain/learning-piece";
import { t } from "@/i18n";

import { GonePage } from "./gone-page";
import { learningPieceStatusLabel } from "./status-labels";
import { LinkedTrack, TrackLinkSheet } from "./track-link-picker";
import { trackMessage } from "./track-message";
import { useStoredPage } from "./use-stored-page";

const STATUSES: readonly LearningPieceStatus[] = ["learning", "comfortable", "paused", "archived"];
const back = () => ({
  href: "/music-practice/apprentissage#repertoire",
  label: t("musicPractice.apprentissage.repertoire"),
});

const storedPieces = async () => {
  const { getLearningPiece, subscribe } = await getLearningPieceUseCases();
  return { get: getLearningPiece, subscribe };
};

/** A piece being learned (012 US-C3): edited where it is read (028). */
export function LearningPieceDetail({ id }: { id: string }) {
  const { read, reload } = useStoredPage(storedPieces, id);
  return (
    <DirectEditScope key={id} owner={{ kind: "learning_piece", id }} onSaved={reload}>
      <PiecePage stored={read?.row} tracks={read?.tracks ?? []} />
    </DirectEditScope>
  );
}

function PiecePage({
  stored,
  tracks,
}: {
  stored: LearningPiece | null | undefined;
  tracks: Item[];
}) {
  const { owner } = useDirectEdit();
  const { shown } = useLastLive(stored);

  if (stored === undefined) return <main className="min-h-24" aria-busy="true" />;
  if (shown !== null) return <LivePiece piece={shown} tracks={tracks} />;
  return (
    <GonePage
      owner={owner}
      exists={stored !== null}
      back={back()}
      message={t("musicPractice.piece.notFound")}
    />
  );
}

function LivePiece({ piece, tracks }: { piece: LearningPiece; tracks: Item[] }) {
  const { apply, save, show } = useDirectEdit();
  const [linking, setLinking] = useState(false);
  const { id, linkedTrackId } = piece;
  const focus = useSheetFocus("track", linkedTrackId !== null);

  return (
    <main className="flex flex-col gap-4" data-editing="direct" data-testid="learning-piece-detail">
      <DetailBackLink {...back()} />
      <header>
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={piece.title}
          rules={TEXT_RULES.learning_piece.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => pieceEdit(id, () => ({ title: value ?? "" }))}
          messages={{ changed: t("edit.saved.title"), tooLong: t("validation.titleTooLong") }}
        />
        <UnfinishedOffer field="title" />
      </header>

      <EditHint />

      <div data-field="status" data-pattern="choice">
        <Select
          label={t("field.status")}
          value={piece.status}
          onChange={(event) => {
            const status = event.target.value as LearningPieceStatus;
            void save(
              pieceEdit(id, () => ({ status })),
              t("edit.saved.status"),
            );
          }}
          options={STATUSES.map((value) => ({ value, label: learningPieceStatusLabel(value) }))}
          className="w-full"
          data-testid="learning-piece-status"
        />
      </div>

      <Button
        className="w-fit"
        onClick={async () => {
          const logs = await getPracticeLogUseCases();
          await logs.markDoneToday({ exerciseIds: [], learningPieceId: id });
        }}
        data-testid="learning-piece-practice-log"
      >
        {t("musicPractice.markDone")}
      </Button>

      <SettingsSection>
        <SettingsLine field="track" label={t("musicPractice.track.label")}>
          {linkedTrackId === null ? null : (
            <LinkedTrack
              field="track"
              name={t("musicPractice.track.name")}
              trackId={linkedTrackId}
              tracks={tracks}
              onChange={() => setLinking(true)}
            />
          )}
        </SettingsLine>
      </SettingsSection>
      <AddLine
        fields={
          linkedTrackId === null
            ? [
                {
                  field: "track",
                  label: t("musicPractice.track.label"),
                  name: t("musicPractice.track.addName"),
                  onOpen: () => setLinking(true),
                },
              ]
            : []
        }
      />

      <TrackLinkSheet
        open={linking}
        value={linkedTrackId}
        tracks={tracks}
        onPick={async (trackId) => {
          const undo = await apply(pieceTrackEdit(id, trackId));
          focus.leaves(trackId !== null);
          if (undo !== null) show(undo, trackMessage(linkedTrackId, trackId));
        }}
        onClose={() => {
          setLinking(false);
          focus.closed();
        }}
      />
    </main>
  );
}
