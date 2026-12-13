"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { getDjSetUseCases, getItemUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import type { DjSet, DjSetStatus, SetlistLine } from "@/domain/dj-set";
import { djSetStatusLabel } from "@/components/music-practice/status-labels";
import { DetailBackLink } from "@/components/DetailBackLink";
import { Button } from "@/components/ui/Button";
import { QUIET_DELETE_CLASSES } from "@/components/ui/button-styles";
import { cardClasses } from "@/components/ui/Card";
import { fieldClasses } from "@/components/ui/field-styles";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { formatTrackLabel, TrackLinkPicker } from "@/components/music-practice/track-link-picker";

function statusLabel(status: DjSetStatus): string {
  return djSetStatusLabel(status);
}

export function DjSetDetail({ id }: { id: string }) {
  const [djSet, setDjSet] = useState<DjSet | undefined>();
  const [tracks, setTracks] = useState<Item[]>([]);
  const [performedAt, setPerformedAt] = useState("");
  const [lineText, setLineText] = useState("");
  const [linkLineIndex, setLinkLineIndex] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const uc = await getDjSetUseCases();
    const row = await uc.getDjSet(id);
    setDjSet(row);
    if (row?.performedAt) setPerformedAt(row.performedAt);
    const items = await getItemUseCases();
    setTracks(await items.listItems("music_track"));
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (djSet === undefined) return <p className="text-sm text-sourdine">…</p>;

  const deleted = djSet.deletedAt !== null;

  const persistSetlist = async (setlist: SetlistLine[]) => {
    const uc = await getDjSetUseCases();
    const next = await uc.updateDjSet(id, { setlist });
    setDjSet(next);
  };

  const addLine = async () => {
    const text = lineText.trim();
    if (!text) return;
    const setlist = [...djSet.setlist, { sortOrder: djSet.setlist.length, text }];
    setLineText("");
    await persistSetlist(setlist);
  };

  const moveLine = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= djSet.setlist.length) return;
    const setlist = [...djSet.setlist];
    const tmp = setlist[index];
    setlist[index] = setlist[target];
    setlist[target] = tmp;
    await persistSetlist(setlist.map((line, sortOrder) => ({ ...line, sortOrder })));
  };

  const removeLine = async (index: number) => {
    const setlist = djSet.setlist
      .filter((_, i) => i !== index)
      .map((line, sortOrder) => ({ ...line, sortOrder }));
    await persistSetlist(setlist);
  };

  const setLineTrack = async (index: number, trackId: string | null) => {
    const setlist = djSet.setlist.map((line, i) =>
      i === index ? { ...line, trackId: trackId ?? undefined } : line,
    );
    await persistSetlist(setlist);
    setLinkLineIndex(null);
  };

  const onStatusChange = async (status: DjSetStatus) => {
    const uc = await getDjSetUseCases();
    if (status === "performed") {
      const next = await uc.markPerformed(id, performedAt || undefined);
      setDjSet(next);
      return;
    }
    if (status === "cancelled") {
      const next = await uc.cancelDjSet(id);
      setDjSet(next);
      return;
    }
    const next = await uc.updateDjSet(id, { status });
    setDjSet(next);
  };

  const transitionPlanned = async () => {
    const uc = await getDjSetUseCases();
    const next = await uc.transitionPlannedToPerformed(id, performedAt || undefined);
    setDjSet(next);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="dj-set-detail">
      <div className="flex flex-col gap-1">
        <DetailBackLink href="/music-practice/dj-sets" label={t("musicPractice.tabs.djSets")} />
        <h1>{djSet.title}</h1>
      </div>

      {deleted && (
        <Button
          variant="secondary"
          className="w-fit"
          onClick={async () => {
            const uc = await getDjSetUseCases();
            setDjSet(await uc.restoreDjSet(id));
          }}
          data-testid="dj-set-restore"
        >
          {t("musicPractice.restore")}
        </Button>
      )}

      <Select
        label={t("field.status")}
        value={djSet.status}
        disabled={deleted}
        onChange={(e) => void onStatusChange(e.target.value as DjSetStatus)}
        options={(["planned", "performed", "cancelled"] as DjSetStatus[]).map((status) => ({
          value: status,
          label: statusLabel(status),
        }))}
        className="w-full"
        data-testid="dj-set-status"
      />

      {(djSet.status === "performed" || djSet.status === "planned") && (
        <TextField
          label={t("musicPractice.performedAt")}
          type="date"
          value={performedAt}
          onChange={(e) => setPerformedAt(e.target.value)}
          className="w-full"
          data-testid="dj-set-performed-at"
        />
      )}

      {(djSet.status === "planned" || !deleted) && djSet.status !== "cancelled" && (
        <div className="flex flex-wrap gap-2">
          {djSet.status === "planned" && (
            <Button
              variant="secondary"
              onClick={() => void transitionPlanned()}
              data-testid="dj-set-transition-performed"
            >
              {t("musicPractice.dj.markPerformed")}
            </Button>
          )}
          {!deleted && (
            <Button
              variant="quiet"
              onClick={() => void onStatusChange("cancelled")}
              data-testid="dj-set-cancel"
            >
              {t("musicPractice.dj.cancel")}
            </Button>
          )}
        </div>
      )}

      <section className="flex flex-col gap-2" aria-labelledby="dj-set-setlist-title">
        <h2 id="dj-set-setlist-title" className="text-base">
          {t("musicPractice.setlist")}
        </h2>
        <ul className="flex flex-col gap-2" data-testid="dj-set-setlist">
          {djSet.setlist.map((line, index) => (
            <li
              key={`${line.sortOrder}-${line.text}`}
              className={cardClasses({ padding: "sm", className: "flex flex-col gap-1" })}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{line.text}</span>
                <div className="flex shrink-0">
                  <IconButton
                    variant="quiet"
                    label={t("musicPractice.setlist.moveUp")}
                    icon={<ArrowUp className="size-5" strokeWidth={1.75} />}
                    onClick={() => void moveLine(index, -1)}
                  />
                  <IconButton
                    variant="quiet"
                    label={t("musicPractice.setlist.moveDown")}
                    icon={<ArrowDown className="size-5" strokeWidth={1.75} />}
                    onClick={() => void moveLine(index, 1)}
                  />
                  <IconButton
                    variant="quiet"
                    label={t("musicPractice.setlist.removeLine")}
                    icon={<X className="size-5" strokeWidth={1.75} />}
                    onClick={() => void removeLine(index)}
                  />
                </div>
              </div>
              {line.trackId && (
                <p className="text-sm text-sourdine">
                  {formatTrackLabel(tracks.find((row) => row.id === line.trackId))}
                </p>
              )}
              <Button
                variant="quiet"
                size="sm"
                className="-ml-3 w-fit"
                onClick={() => setLinkLineIndex(index)}
              >
                {t("musicPractice.trackLink.title")}
              </Button>
              {linkLineIndex === index && (
                <TrackLinkPicker
                  value={line.trackId ?? null}
                  tracks={tracks}
                  onChange={(trackId) => void setLineTrack(index, trackId)}
                  testId={`dj-setline-track-${index}`}
                />
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-end gap-2">
          <input
            value={lineText}
            onChange={(e) => setLineText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addLine();
              }
            }}
            placeholder={t("musicPractice.setlist.linePlaceholder")}
            aria-label={t("musicPractice.setlist.lineText")}
            className={fieldClasses({ className: "min-w-0 flex-1" })}
            data-testid="dj-set-setlist-line-text"
          />
          <Button
            variant="secondary"
            className="shrink-0"
            onClick={() => void addLine()}
            data-testid="dj-set-setlist-add"
          >
            {t("musicPractice.setlist.addLine")}
          </Button>
        </div>
      </section>

      {!deleted && (
        <button
          type="button"
          className={`-ml-3 ${QUIET_DELETE_CLASSES}`}
          onClick={async () => {
            const uc = await getDjSetUseCases();
            setDjSet(await uc.deleteDjSet(id));
          }}
          data-testid="dj-set-delete"
        >
          {t("action.delete")}
        </button>
      )}
    </div>
  );
}
