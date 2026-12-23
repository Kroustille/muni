"use client";

import type { ReactNode } from "react";

import { itemEdit, sagaEdit, seriesEdit } from "@/application/direct-edit/work-edits";
import { DirectChoice } from "@/components/direct-edit/direct-choice";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectPair } from "@/components/direct-edit/direct-pair";
import { DirectTags } from "@/components/direct-edit/direct-tags";
import { FieldRead } from "@/components/direct-edit/field-read";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import type { Item } from "@/domain/item";
import { BOOK_MOODS, BOOK_PACES } from "@/domain/item-book";
import { formatCalendarDateFr } from "@/i18n/format";
import { t, type MessageKey } from "@/i18n";

import { settingRows, type ReadContext } from "./item-read-model";

export type ReleaseReminder = { enabled: boolean; airDate: string | null };

/** The settings whose words are typed: a crash can leave some of them. */
const TYPED = ["tags", "series", "saga"] as const;

/** « Rangement » of a book or a film (028 FR-041): one line for each setting filled or open. */
export function WorkSettings({
  item,
  ctx,
  tagSuggestions,
  reminder,
  onLoan,
  onReminder,
}: {
  /** With the current names of its people (`withPersonNames`). */
  item: Item;
  ctx: ReadContext;
  tagSuggestions: readonly string[];
  /** Of a series. */
  reminder: ReleaseReminder;
  onLoan(): void;
  onReminder(): void;
}) {
  const { openField } = useDirectEdit();
  const { id } = item;
  const values = new Map(settingRows(item, ctx).map(({ key, value }) => [key, value]));
  const shows = (field: string) => values.has(field) || openField === field;
  const line = (field: string, label: string, content: ReactNode) => (
    <SettingsLine field={field} label={label}>
      {content}
    </SettingsLine>
  );

  return (
    <>
      <SettingsSection>
        {shows("tags")
          ? line(
              "tags",
              t("books.tags"),
              <DirectTags
                field="tags"
                name={t("edit.name.tags")}
                tags={item.tags ?? []}
                suggestions={tagSuggestions}
                edit={(change) => itemEdit(id, (current) => ({ tags: change(current.tags ?? []) }))}
                messages={{ changed: t("edit.saved.tags") }}
              />,
            )
          : null}
        {shows("series")
          ? line("series", t("books.series.name"), <Series item={item} read={values.get("series")} />)
          : null}
        {shows("saga")
          ? line("saga", t("movies.franchise.name"), <Saga item={item} read={values.get("saga")} />)
          : null}
        {shows("mood")
          ? line(
              "mood",
              t("books.discovery.mood"),
              <DirectChoice
                field="mood"
                name={t("edit.name.ambiance")}
                value={item.mood}
                options={BOOK_MOODS.map((mood) => ({
                  value: mood,
                  label: t(`books.mood.${mood}` as MessageKey),
                }))}
                clearable
                edit={(mood) => itemEdit(id, () => ({ mood }))}
                messages={{
                  changed: t(item.mood === null ? "edit.added.ambiance" : "edit.saved.ambiance"),
                  removed: t("edit.removed.ambiance"),
                }}
              >
                {values.get("mood")}
              </DirectChoice>,
            )
          : null}
        {shows("pace")
          ? line(
              "pace",
              t("books.discovery.pace"),
              <DirectChoice
                field="pace"
                name={t("edit.name.pace")}
                value={item.pace}
                options={BOOK_PACES.map((pace) => ({
                  value: pace,
                  label: t(`books.pace.${pace}` as MessageKey),
                }))}
                clearable
                edit={(pace) => itemEdit(id, () => ({ pace }))}
                messages={{
                  changed: t(item.pace === null ? "edit.added.pace" : "edit.saved.pace"),
                  removed: t("edit.removed.pace"),
                }}
              >
                {values.get("pace")}
              </DirectChoice>,
            )
          : null}
        {values.has("loan")
          ? line(
              "loan",
              t("books.loan.to"),
              <FieldRead
                field="loan"
                pattern="person"
                name={t("edit.name.loan")}
                value={values.get("loan")}
                onOpen={onLoan}
              >
                {values.get("loan")}
              </FieldRead>,
            )
          : null}
        {reminder.enabled
          ? line(
              "reminder",
              t("edit.label.reminder"),
              <Reminder airDate={reminder.airDate} today={ctx.todayKey} onOpen={onReminder} />,
            )
          : null}
      </SettingsSection>
      {TYPED.map((field) => (
        <UnfinishedOffer key={field} field={field} />
      ))}
    </>
  );
}

function Reminder({
  airDate,
  today,
  onOpen,
}: {
  airDate: string | null;
  today: string;
  onOpen(): void;
}) {
  const said =
    airDate === null ? t("edit.reminder.noDate") : formatCalendarDateFr(airDate, today);
  return (
    <FieldRead
      field="reminder"
      pattern="date"
      name={t("edit.name.reminder")}
      value={said}
      onOpen={onOpen}
    >
      {said}
    </FieldRead>
  );
}

/** « 1,5 » is typed with a comma in French. */
const typedNumber = (text: string): string => text.replace(",", ".");
const numberOf = (value: number | null): string =>
  value === null ? "" : String(value).replace(".", ",");

/** Série and tome, together (FR-016). */
function Series({ item, read }: { item: Item; read: string | undefined }) {
  return (
    <DirectPair
      field="series"
      name={t("edit.name.series")}
      first={{ value: item.seriesName ?? "", name: t("edit.name.series") }}
      second={{
        value: numberOf(item.seriesPosition),
        name: t("edit.name.seriesPosition"),
        inputMode: "numeric",
      }}
      edit={(name, position) => {
        const edit = seriesEdit(item.id, name, typedNumber(position));
        return "error" in edit ? { error: t("edit.series.number") } : edit;
      }}
      messages={{
        changed: t("edit.saved.series"),
        added: t("edit.added.series"),
        removed: t("edit.removed.series"),
      }}
    >
      {read}
    </DirectPair>
  );
}

/** Saga and ordre, together. */
function Saga({ item, read }: { item: Item; read: string | undefined }) {
  return (
    <DirectPair
      field="saga"
      name={t("edit.name.saga")}
      first={{ value: item.franchiseName ?? "", name: t("edit.name.saga") }}
      second={{
        value: numberOf(item.franchiseOrder),
        name: t("edit.name.sagaOrder"),
        inputMode: "numeric",
      }}
      edit={(name, order) => {
        const edit = sagaEdit(item.id, name, typedNumber(order));
        return "error" in edit ? { error: t("edit.saga.number") } : edit;
      }}
      messages={{
        changed: t("edit.saved.saga"),
        added: t("edit.added.saga"),
        removed: t("edit.removed.saga"),
      }}
    >
      {read}
    </DirectPair>
  );
}
