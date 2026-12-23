"use client";

import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ComponentProps,
} from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { finishDateEdit, itemEdit, statusEdit } from "@/application/direct-edit/work-edits";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { BookEditionsSection, useHasEditions } from "@/components/books/book-editions-section";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { useAnyFieldOpen } from "@/components/direct-edit/open-field";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { recommendedByLabel } from "@/components/fields/labels";
import { LinkedSection } from "@/components/links/linked-section";
import { domainColor } from "@/components/list-type-visual";
import {
  isReminderSet,
  ReleaseReminderSheet,
  useReleaseReminder,
} from "@/components/movies/release-reminder-sheet";
import { usePersonNames } from "@/components/people-places/use-person-names";
import { ReadingDaysSection } from "@/components/reading-days/reading-days-section";
import {
  useBookReadingDays,
  type BookReadingDays,
} from "@/components/reading-days/use-book-reading-days";
import type { Item, ItemPatch, ItemType } from "@/domain/item";
import { finishDateChoiceOf, finishedStatusFor, isFinished } from "@/domain/item-finish";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";

import { FinishDateChoice } from "./finish-date-choice";
import { FinishDaySheet } from "./finish-day-sheet";
import { finishQuestion } from "./finish-question";
import { ItemEpisodes, NextEpisodeAction } from "./item-episodes";
import { isLent, isRecommended } from "./item-picks";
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
type SheetField = "recommendedBy" | "finishedOn" | "loan" | "reminder" | "edition";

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

function WorkPage({
  item,
  tagSuggestions,
  headingLevel = 1,
  onReload,
  onDelete,
}: WorkReadViewProps) {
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
  const [question, onQuestion] = useFinishQuestion(item);
  // « Je l'ai » and « + Pas encore chez moi » replace each other under the finger.
  const ownedFocus = useSheetFocus("notOwned", showsNotOwnedChip(item));

  const { id, title, type } = item;
  const series = type === "movie" && item.mediaKind === "series";
  const openSheet = (field: SheetField) => {
    onQuestion("sheet_opened");
    setSheet(field);
  };
  const closeSheet = () => setSheet(null);
  const setNotOwned = (notOwned: boolean) => {
    void save(
      itemEdit(id, () => ({ notOwned })),
      t(notOwned ? "books.wishlist.notOwnedToast" : "books.wishlist.gotItToast", { title }),
    ).then((saved) => {
      if (!saved) return;
      ownedFocus.leaves(notOwned);
      ownedFocus.closed();
    });
  };
  /** An episode: the same chip undoes it, so no toast (FR-022). */
  const saveEpisode = (patch: ItemPatch) =>
    save(
      itemEdit(id, () => patch),
      null,
    );

  const adds = emptyFields(
    shown,
    { reminder: isReminderSet(reminder), hasEditions, ctx },
    {
      open,
      openSheet,
      notOwned: () => setNotOwned(true),
    },
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <WorkHeader
          item={shown}
          ctx={ctx}
          headingLevel={headingLevel}
          onRecommender={() => openSheet("recommendedBy")}
          onFinishDay={() => openSheet("finishedOn")}
        />
        <EditHint />
      </div>

      <WorkQuickActions
        item={item}
        today={ctx.todayKey}
        readingDays={readingDays}
        finishAsked={question !== "folded"}
        onStatus={(finished) => onQuestion(finished ? "finished_here" : "unfinished")}
        onGotIt={() => setNotOwned(false)}
        onEpisode={saveEpisode}
      />

      <WorkImpressions item={item} />

      <WorkSettings
        item={shown}
        ctx={ctx}
        tagSuggestions={tagSuggestions}
        reminderDay={isReminderSet(reminder) ? reminder.airDate : null}
        onLoan={() => openSheet("loan")}
        onReminder={() => openSheet("reminder")}
      />
      <AddLine fields={adds} />

      <ItemQuotes item={item} direct />
      {readingDays.section !== null ? <ReadingDaysSection {...readingDays.section} /> : null}
      {series ? <ItemEpisodes item={item} onSave={saveEpisode} /> : null}
      {type === "book" ? (
        <BookEditionsSection
          item={{ ...item, type }}
          pickerOpen={sheet === "edition"}
          onPickerClose={closeSheet}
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

      <RecommenderSheet item={item} open={sheet === "recommendedBy"} onClose={closeSheet} />
      <FinishDaySheet
        item={item}
        today={ctx.todayKey}
        open={sheet === "finishedOn"}
        onClose={closeSheet}
      />
      {type === "book" ? (
        <LoanSheet item={item} today={ctx.todayKey} open={sheet === "loan"} onClose={closeSheet} />
      ) : null}
      {series ? (
        <ReleaseReminderSheet item={item} open={sheet === "reminder"} onClose={closeSheet} />
      ) : null}
    </div>
  );
}

/** « Terminé quand ? »: when it shows and when it folds, with what the page tells it. */
function useFinishQuestion(item: Item) {
  const [state, dispatch] = useReducer(finishQuestion, "folded");
  const fieldOpen = useAnyFieldOpen();
  const finished = isFinished(item);
  const was = useRef({ fieldOpen, finished });
  useEffect(() => {
    const before = was.current;
    was.current = { fieldOpen, finished };
    if (before.finished && !finished) dispatch("unfinished");
    if (before.fieldOpen !== fieldOpen) dispatch(fieldOpen ? "field_opened" : "field_closed");
  }, [fieldOpen, finished]);
  return [state, dispatch] as const;
}

/** Status, « Terminé quand ? » just after « Lu », « Je l'ai », the page, « J'ai lu aujourd'hui » until « Lu », the next episode. */
function WorkQuickActions({
  item,
  today,
  readingDays,
  finishAsked,
  onStatus,
  onGotIt,
  onEpisode,
}: {
  item: Item;
  today: string;
  readingDays: BookReadingDays;
  /** « Terminé quand ? » is on the page. */
  finishAsked: boolean;
  /** A status was touched: `finished` for « Lu » or « Vu ». False again when it wasn't saved. */
  onStatus(finished: boolean): void;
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
            onChange={(next) => {
              const finishes = next === finishedStatusFor(type);
              if (finishes) onStatus(true);
              void save(statusEdit(id, next, today), t("edit.saved.status")).then((saved) => {
                if (finishes && !saved) onStatus(false);
              });
            }}
          />
        </div>
      )}
      {finishAsked && isFinished(item) && (type === "book" || type === "movie") ? (
        <FinishDateChoice
          type={type}
          value={finishDateChoiceOf(item, today)}
          todayKey={today}
          onChange={(choice) => void save(finishDateEdit(id, choice, today), t("edit.saved.date"))}
          saveOn="leave"
        />
      ) : null}
      {showsNotOwnedChip(item) ? (
        <div className="flex w-fit" data-field="notOwned" data-pattern="toggle">
          <GotItButton onPress={onGotIt} />
        </div>
      ) : null}
      {pagesStepperApplies(item) ? <ItemPagesField item={item} /> : null}
      {type === "book" && !isFinished(item) ? (
        <ReadToday book={item} today={readingDays.today} />
      ) : null}
      {type === "movie" && item.mediaKind === "series" ? (
        <NextEpisodeAction item={item} onSave={onEpisode} />
      ) : null}
    </ItemQuickActions>
  );
}

/** « J'ai lu aujourd'hui », until « Lu »: the status it goes with takes the focus it had. */
function ReadToday(props: ComponentProps<typeof ReadTodayAction>) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    const page = own?.closest("section");
    return () => {
      if (own?.contains(document.activeElement) !== true) return;
      requestAnimationFrame(() => {
        const status = page?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (document.activeElement === document.body) status?.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <div ref={box}>
      <ReadTodayAction {...props} />
    </div>
  );
}

/** « Tes impressions », with its title as soon as there is a word, or a cursor. */
export function WorkImpressions({ item }: { item: Item }) {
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
    recommendedBy: () => !isRecommended(item),
    tags: () => !settings.has("tags"),
    loan: () => !isLent(item),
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
