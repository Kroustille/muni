"use client";

import { Pin } from "lucide-react";
import { useMemo, useState } from "react";

import {
  COMPOSITION_TABS,
  compositionListView,
  type CompositionListRow,
  type CompositionTab,
} from "@/application/music-practice/composition-list-view";
import { getMusicCompositionUseCases } from "@/composition/client";
import { FEATURE_VISUAL, domainColor, domainTint } from "@/components/list-type-visual";
import { ListRow } from "@/components/rows/ListRow";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import { t, type MessageKey } from "@/i18n";
import { compositionHref, fill, rowMetaText, stageLabel } from "./composition-format";
import { useCompositionData } from "./use-compositions";

const MUSIC = FEATURE_VISUAL.musicPractice;

const TAB_KEYS: Record<CompositionTab, MessageKey> = {
  in_progress: "musicPractice.composition.tabs.in_progress",
  paused: "musicPractice.composition.tabs.paused",
  finished: "musicPractice.composition.tabs.finished",
  archived: "musicPractice.composition.tabs.archived",
};

/** The `Guitar` tile in the music colour (list rows, Aujourd'hui). */
export function CompositionIconTile({ size = "md" }: { size?: "sm" | "md" }) {
  const Icon = MUSIC.icon;
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-[10px] ${
        size === "sm" ? "size-9" : "size-10"
      }`}
      style={{ backgroundColor: domainTint("musicPractice"), color: domainColor("musicPractice") }}
    >
      <Icon className="size-5" strokeWidth={1.8} />
    </span>
  );
}

function CompositionRow({
  row,
  today,
  withStage,
}: {
  row: CompositionListRow;
  today: string;
  withStage: boolean;
}) {
  const metaText = rowMetaText(row.meta, today);
  const meta = row.running ? (
    <span className="font-semibold text-musique">{t("musicPractice.composition.runningRow")}</span>
  ) : withStage ? (
    fill(t("musicPractice.composition.stageMeta"), { stage: stageLabel(row.stage), meta: metaText })
  ) : (
    metaText
  );
  return (
    <ListRow
      itemId={row.composition.id}
      href={compositionHref(row.composition.id)}
      testId={`composition-row-${row.composition.id}`}
      title={row.composition.title}
      meta={meta}
      leading={<CompositionIconTile />}
      trailing={
        row.pinned ? (
          <Pin
            className="size-4 text-musique"
            strokeWidth={2}
            role="img"
            aria-label={t("musicPractice.composition.pinned")}
          />
        ) : null
      }
    />
  );
}

/**
 * « Compositions » (022 US1, ui-routes § Compositions list): a title-only quick add, the four
 * status tabs, and « En cours » grouped by stage, closest to release first.
 */
export function CompositionList() {
  const { ready, today, compositions, sessions, refresh } = useCompositionData();
  const { showUndo } = useUndoDelete();
  const [tab, setTab] = useState<CompositionTab>("in_progress");
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");

  const view = useMemo(
    () => compositionListView({ compositions, sessions, today, tab, query: search }),
    [compositions, sessions, today, tab, search],
  );

  const quickAdd = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const uc = await getMusicCompositionUseCases();
    const created = await uc.createComposition({ title: trimmed });
    setTitle("");
    setTab("in_progress");
    await refresh();
    showUndo({
      message: fill(t("musicPractice.composition.added"), { title: created.title }),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await uc.deleteComposition(created.id);
        await refresh();
      },
    });
  };

  const rows = tab === "in_progress" ? view.groups.flatMap((group) => group.rows) : view.flat;

  return (
    <div className="flex flex-col gap-4" data-testid="composition-list">
      <h1 className="sr-only">{t("musicPractice.tabs.compositions")}</h1>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void quickAdd();
        }}
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={t("musicPractice.composition.quickAdd.placeholder")}
          placeholder={t("musicPractice.composition.quickAdd.placeholder")}
          maxLength={200}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-base text-foreground"
          data-testid="composition-quick-add-title"
        />
        <Button variant="secondary" type="submit" data-testid="composition-quick-add-submit">
          {t("action.add")}
        </Button>
      </form>

      {!ready ? (
        <div aria-busy="true" className="min-h-40" />
      ) : view.empty ? (
        <p className="max-w-prose py-6 text-encre" data-testid="composition-empty">
          {t("musicPractice.empty.compositions")}
        </p>
      ) : (
        <>
          <div data-testid="composition-tabs">
            <SegmentedTabList
              label={t("musicPractice.filter.status")}
              value={tab}
              onChange={setTab}
              options={COMPOSITION_TABS.map((value) => ({
                value,
                label: t(TAB_KEYS[value]),
                testId: `composition-tab-${value}`,
              }))}
            />
          </div>

          <input
            type="search"
            placeholder={t("musicPractice.search")}
            aria-label={t("musicPractice.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base"
            data-testid="composition-search"
          />

          {rows.length === 0 ? (
            <p className="py-4 text-sourdine" data-testid="composition-empty-tab">
              {t("musicPractice.composition.emptyTab")}
            </p>
          ) : tab === "in_progress" ? (
            view.groups.map((group) => (
              <section
                key={group.stage ?? "none"}
                className="flex flex-col"
                data-testid={`composition-group-${group.stage ?? "none"}`}
              >
                <h2 className="surtitre">{stageLabel(group.stage)}</h2>
                <ul className="flex flex-col">
                  {group.rows.map((row) => (
                    <CompositionRow
                      key={row.composition.id}
                      row={row}
                      today={today}
                      withStage={false}
                    />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <ul className="flex flex-col" data-testid={`composition-flat-${tab}`}>
              {view.flat.map((row) => (
                <CompositionRow
                  key={row.composition.id}
                  row={row}
                  today={today}
                  withStage={tab !== "finished"}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
