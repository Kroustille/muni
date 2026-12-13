"use client";

import { useCallback, useEffect, useState } from "react";

import {
  getItemUseCases,
  getLearningPieceUseCases,
  getPracticeLogUseCases,
} from "@/composition/client";
import type { Item } from "@/domain/item";
import type { LearningPiece, LearningPieceStatus } from "@/domain/learning-piece";
import { learningPieceStatusLabel } from "@/components/music-practice/status-labels";
import { DetailBackLink } from "@/components/DetailBackLink";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { t } from "@/i18n";
import { TrackLinkPicker } from "@/components/music-practice/track-link-picker";

export function LearningPieceDetail({ id }: { id: string }) {
  const [piece, setPiece] = useState<LearningPiece | undefined>();
  const [tracks, setTracks] = useState<Item[]>([]);

  const refresh = useCallback(async () => {
    const uc = await getLearningPieceUseCases();
    setPiece(await uc.getLearningPiece(id));
    const items = await getItemUseCases();
    setTracks(await items.listItems("music_track"));
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (piece === undefined) return <p className="text-sm text-sourdine">…</p>;

  const deleted = piece.deletedAt !== null;

  return (
    <div className="flex flex-col gap-4" data-testid="learning-piece-detail">
      <div className="flex flex-col gap-1">
        <DetailBackLink
          href="/music-practice/apprentissage#repertoire"
          label={t("musicPractice.apprentissage.repertoire")}
        />
        <h1>{piece.title}</h1>
      </div>

      {deleted && (
        <Button
          variant="secondary"
          className="w-fit"
          onClick={async () => {
            const uc = await getLearningPieceUseCases();
            setPiece(await uc.restoreLearningPiece(id));
          }}
          data-testid="learning-piece-restore"
        >
          {t("musicPractice.restore")}
        </Button>
      )}

      <Select
        label={t("field.status")}
        value={piece.status}
        disabled={deleted}
        onChange={async (e) => {
          const uc = await getLearningPieceUseCases();
          setPiece(await uc.updatePiece(id, { status: e.target.value as LearningPieceStatus }));
        }}
        options={(["learning", "comfortable", "paused", "archived"] as LearningPieceStatus[]).map(
          (status) => ({ value: status, label: learningPieceStatusLabel(status) }),
        )}
        className="w-full"
        data-testid="learning-piece-status"
      />

      <TrackLinkPicker
        value={piece.linkedTrackId}
        tracks={tracks}
        onChange={async (trackId) => {
          const uc = await getLearningPieceUseCases();
          setPiece(await uc.updatePiece(id, { linkedTrackId: trackId }));
        }}
        testId="learning-piece-track-picker"
      />

      <Button
        className="w-fit"
        onClick={async () => {
          const logUc = await getPracticeLogUseCases();
          await logUc.markDoneToday({ exerciseIds: [], learningPieceId: id });
          await refresh();
        }}
        data-testid="learning-piece-practice-log"
      >
        {t("musicPractice.markDone")}
      </Button>
    </div>
  );
}
