"use client";

import { useEffect, useRef, useState } from "react";

import { workSiblings } from "@/application/books/work-grouping";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { finishDateEdit, itemEdit, statusEdit } from "@/application/direct-edit/work-edits";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { BookEditionsSection } from "@/components/books/book-editions-section";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { recommendedByLabel } from "@/components/fields/labels";
import { LinkedSection } from "@/components/links/linked-section";
import { domainColor } from "@/components/list-type-visual";
import {
  ReleaseReminderSheet,
  useReleaseReminder,
} from "@/components/movies/release-reminder-sheet";
import { usePersonNames } from "@/components/people-places/use-person-names";
import { ReadingDaysSection } from "@/components/reading-days/reading-days-section";
import {
  useBookReadingDays,
  type BookReadingDays,
} from "@/components/reading-days/use-book-reading-days";
import { getItemUseCases } from "@/composition/client";
import type { Item, ItemPatch, ItemType } from "@/domain/item";
import { finishDateChoiceOf, finishedStatusFor } from "@/domain/item-finish";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";

import { FinishDateChoice } from "./finish-date-choice";
import { ItemEpisodes, NextEpisodeAction } from "./item-episodes";
import { ItemPagesField } from "./item-pages-field";
import { GotItButton, ItemQuickActions, ReadTodayAction, StatusTabs } from "./item-quick-actions";
import { ItemQuotes } from "./item-quotes";
import {
  catalogRows,
  itemDomain,
  pagesStepperApplies,
  quickStatusOptions,
  settingRows,
  showsNotOwnedChip,
  type ReadContext,
} from "./item-read-model";
import { ImpressionsSection, Informations, Synopsis } from "./item-sections";
import { LoanSheet } from "./loan-sheet";
import { RecommenderSheet } from "./recommender-sheet";
import { useFocusHandOver } from "./use-focus-hand-over";
import { WorkHeader } from "./work-header";
import { WorkSettings } from "./work-settings";

export type WorkReadViewProps = {
  /** A book, a film or a series. */
  item: Item;
  tagSuggestions: readonly string[];
  /** h1 on the page, h2 in the desktop split panel. */
  headingLevel?: 1 | 2;
  /** Reads the item back after a write. Return its promise: a field then closes on its new value. */
  onReload(): void | Promise<void>;
  onDelete(): void;
};

/** The fields with a small sheet of their own. */
type SheetField = "recommendedBy" | "loan" | "reminder" | "edition";

/** A book's, a film's or a series' page: read, and edited where it is read (028 stage 2). */
export function WorkReadView(props: WorkReadViewProps) {
  return (
    <DirectEditScope
      key={props.item.id}
      owner={{ kind: "item", id: props.item.id }}
      onSaved={props.onReload}
    >
      <WorkPage {...props} />
    </DirectEditScope>
  );
}

function WorkPage({ item, tagSuggestions, headingLevel = 1, onReload, onDelete }: WorkReadViewProps) {
  const { open, save } = useDirectEdit();
  const ctx: ReadContext = {
    todayKey: localCalendarDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  // 017: « Conseillé par » and « Prêté à » show the person's current name.
  const shown = withPersonNames(item, usePersonNames());
  const readingDays = useBookReadingDays(item);
  const reminder = useReleaseReminder(item);
  const hasEditions = useHasEditions(item);
  const [sheet, setSheet] = useState<SheetField | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const handOver = useFocusHandOver(rootRef);

  const { id, title, type } = item;
  const series = type === "movie" && item.mediaKind === "series";
  const closeSheet = (field: SheetField) => () => {
    setSheet(null);
    handOver(field);
  };
  const setNotOwned = (notOwned: boolean) => {
    handOver("notOwned");
    void save(
      itemEdit(id, () => ({ notOwned })),
      t(notOwned ? "books.wishlist.notOwnedToast" : "books.wishlist.gotItToast", { title }),
    );
  };
  /** An episode: the same chip undoes it, so no toast (FR-022). */
  const saveEpisode = (patch: ItemPatch) =>
    save(
      itemEdit(id, () => patch),
      null,
    );

  const adds = emptyFields(
    shown,
    { reminder: reminder.enabled, hasEditions, ctx },
    {
      open,
      openSheet: setSheet,
      notOwned: () => setNotOwned(true),
    },
  );

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <WorkHeader
          item={shown}
          ctx={ctx}
          headingLevel={headingLevel}
          onRecommender={() => setSheet("recommendedBy")}
        />
        <EditHint />
      </div>

      <WorkQuickActions
        item={item}
        today={ctx.todayKey}
        readingDays={readingDays}
        onGotIt={() => setNotOwned(false)}
        onEpisode={saveEpisode}
      />

      <WorkImpressions item={item} />

      <WorkSettings
        item={shown}
        ctx={ctx}
        tagSuggestions={tagSuggestions}
        reminder={reminder}
        onLoan={() => setSheet("loan")}
        onReminder={() => setSheet("reminder")}
      />
      <AddLine fields={adds} />

      <ItemQuotes item={item} direct />
      {readingDays.section !== null ? <ReadingDaysSection {...readingDays.section} /> : null}
      {series ? <ItemEpisodes item={item} onSave={saveEpisode} /> : null}
      {type === "book" ? (
        <BookEditionsSection
          item={{ ...item, type }}
          direct
          pickerOpen={sheet === "edition"}
          onPickerClose={closeSheet("edition")}
          onChanged={() => void onReload()}
        />
      ) : null}
      <LinkedSection target={{ kind: "item", id }} itemType={type} direct />
      {item.synopsis ? <Synopsis text={item.synopsis} /> : null}
      <Informations rows={catalogRows(item)} imdbId={type === "movie" ? item.imdbId : null} />

      <div>
        <button
          type="button"
          onClick={() => onDelete()}
          data-testid="detail-delete"
          className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        >
          {t("action.delete")}
        </button>
      </div>

      <RecommenderSheet
        item={item}
        open={sheet === "recommendedBy"}
        onClose={closeSheet("recommendedBy")}
      />
      {type === "book" ? (
        <LoanSheet
          item={item}
          today={ctx.todayKey}
          open={sheet === "loan"}
          onClose={closeSheet("loan")}
        />
      ) : null}
      {series ? (
        <ReleaseReminderSheet
          item={item}
          open={sheet === "reminder"}
          onClose={closeSheet("reminder")}
        />
      ) : null}
    </div>
  );
}

/** Status, « Terminé quand ? », « Je l'ai », the page, « J'ai lu aujourd'hui », the next episode. */
function WorkQuickActions({
  item,
  today,
  readingDays,
  onGotIt,
  onEpisode,
}: {
  item: Item;
  today: string;
  readingDays: BookReadingDays;
  onGotIt(): void;
  onEpisode(patch: ItemPatch): Promise<unknown>;
}) {
  const { save } = useDirectEdit();
  const { id, type, status } = item;
  return (
    <ItemQuickActions>
      {status === null ? null : (
        <div data-field="status" data-pattern="choice">
          <StatusTabs
            options={quickStatusOptions(item)}
            value={status}
            onChange={(next) => void save(statusEdit(id, next, today), t("edit.saved.status"))}
          />
        </div>
      )}
      {(type === "book" || type === "movie") && status === finishedStatusFor(type) ? (
        <div data-field="finishedOn" data-pattern="choice">
          <FinishDateChoice
            type={type}
            value={finishDateChoiceOf(item, today)}
            todayKey={today}
            onChange={(choice) => void save(finishDateEdit(id, choice, today), t("edit.saved.date"))}
            saveOn="leave"
          />
        </div>
      ) : null}
      {showsNotOwnedChip(item) ? (
        <div className="flex w-fit" data-field="notOwned" data-pattern="toggle">
          <GotItButton onPress={onGotIt} />
        </div>
      ) : null}
      {pagesStepperApplies(item) ? <ItemPagesField item={item} /> : null}
      {type === "book" ? <ReadTodayAction book={item} today={readingDays.today} /> : null}
      {type === "movie" && item.mediaKind === "series" ? (
        <NextEpisodeAction item={item} onSave={onEpisode} />
      ) : null}
    </ItemQuickActions>
  );
}

/** « Tes impressions », with its title as soon as there is a word, or a cursor. */
function WorkImpressions({ item }: { item: Item }) {
  const { id, notes } = item;
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <div className="not-has-[[data-field]]:hidden">
        <ImpressionsSection title={t("detail.impressions")}>
          <DirectText
            field="notes"
            name={t("edit.name.notes")}
            value={notes}
            rules={TEXT_RULES.item.notes!}
            className="font-voice text-[1.0625rem] leading-[1.45]"
            placeholder={t("detail.addImpressions")}
            edit={(value) => itemEdit(id, () => ({ notes: value }))}
            messages={{
              changed: t("edit.saved.notes"),
              added: t("edit.added.notes"),
              removed: t("edit.removed.notes"),
              tooLong: t("validation.textTooLong"),
            }}
            frame={(text) => (
              <div
                className="border-l-3 py-0.5 pl-3"
                style={{ borderColor: domainColor(itemDomain(item)) }}
              >
                {text}
              </div>
            )}
          />
        </ImpressionsSection>
      </div>
      <UnfinishedOffer field="notes" />
    </>
  );
}

type AddKey =
  | "notes"
  | "recommendedBy"
  | "tags"
  | "loan"
  | "saga"
  | "author"
  | "mood"
  | "pace"
  | "series"
  | "notOwned"
  | "edition"
  | "reminder";

const ADD_LABEL: Record<AddKey, () => string> = {
  notes: () => t("edit.label.notes"),
  recommendedBy: recommendedByLabel,
  tags: () => t("edit.label.tag"),
  loan: () => t("books.loan.to"),
  saga: () => t("movies.franchise.name"),
  author: () => t("field.author"),
  mood: () => t("books.discovery.mood"),
  pace: () => t("books.discovery.pace"),
  series: () => t("books.series.name"),
  notOwned: () => t("books.wishlist.notOwned"),
  edition: () => t("edit.label.edition"),
  reminder: () => t("edit.label.reminder"),
};

/** The « + » line of FR-040, in its order: the first four, then what « Autres… » unfolds. */
const ADD_ORDER: Partial<Record<ItemType, readonly AddKey[]>> = {
  // The author isn't in the table: a book added by hand can lack one, and nothing else adds it.
  book: [
    "notes",
    "recommendedBy",
    "tags",
    "loan",
    "author",
    "mood",
    "pace",
    "series",
    "notOwned",
    "edition",
  ],
  movie: ["notes", "recommendedBy", "tags", "saga", "mood", "pace", "reminder"],
};

const blank = (text: string | null) => (text?.trim() ?? "") === "";

/** What the page has no value for yet. */
function emptyFields(
  item: Item,
  known: { reminder: boolean; hasEditions: boolean | null; ctx: ReadContext },
  on: { open(field: string): void; openSheet(field: SheetField): void; notOwned(): void },
): AddField[] {
  const settings = new Set(settingRows(item, known.ctx).map(({ key }) => key));
  const isEmpty: Record<AddKey, () => boolean> = {
    notes: () => blank(item.notes),
    // Someone whose name isn't read yet is someone.
    recommendedBy: () => blank(item.recommendedBy) && item.recommendedByPersonId === null,
    tags: () => !settings.has("tags"),
    loan: () => !settings.has("loan") && item.loanedToPersonId === null,
    saga: () => !settings.has("saga"),
    author: () => blank(item.author),
    mood: () => !settings.has("mood"),
    pace: () => !settings.has("pace"),
    series: () => !settings.has("series"),
    notOwned: () => !showsNotOwnedChip(item),
    edition: () => known.hasEditions === false,
    reminder: () => item.mediaKind === "series" && !known.reminder,
  };
  const press = (field: AddKey): (() => void) => {
    switch (field) {
      case "recommendedBy":
      case "loan":
      case "reminder":
      case "edition":
        return () => on.openSheet(field);
      case "notOwned":
        return on.notOwned;
      default:
        return () => on.open(field);
    }
  };
  return (ADD_ORDER[item.type] ?? [])
    .filter((field) => isEmpty[field]())
    .map((field) => {
      const label = ADD_LABEL[field]();
      return { field, label, name: label.toLocaleLowerCase("fr"), onOpen: press(field) };
    });
}

/** Whether the library holds another edition of this book; null until it is read. */
function useHasEditions(item: Item): boolean | null {
  const [found, setFound] = useState<boolean | null>(null);
  const { id, type, workId } = item;
  useEffect(() => {
    if (type !== "book" || workId === null) {
      setFound(false);
      return;
    }
    let gone = false;
    let unsubscribe: (() => void) | undefined;
    void getItemUseCases().then((useCases) => {
      if (gone) return;
      const refresh = () =>
        void useCases.listItems("book").then((books) => {
          const book = books.find((entry) => entry.id === id);
          if (gone || book?.type !== "book") return;
          setFound(workSiblings(books, { ...book, type: "book" }).length > 0);
        });
      refresh();
      unsubscribe = useCases.subscribe(refresh);
    });
    return () => {
      gone = true;
      unsubscribe?.();
    };
  }, [id, type, workId]);
  return found;
}
