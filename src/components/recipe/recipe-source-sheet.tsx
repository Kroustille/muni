"use client";

import { BookOpen, Check, Plus, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";

import { exactTitleMatch, searchCookbooks } from "@/application/cookbooks/search-cookbooks";
import {
  cookbookEdit,
  createCookbookEdit,
  hasSource,
  pickCookbookEdit,
  removeCookbookEdit,
  sourcePageEdit,
  type RecipeSourceEdit,
} from "@/application/direct-edit/recipe-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import {
  COOKBOOK_AUTHOR_MAX,
  COOKBOOK_ISBN_MAX,
  COOKBOOK_TITLE_MAX,
  type Cookbook,
} from "@/domain/cookbook";
import { RECIPE_SOURCE_PAGE_MAX, type Item } from "@/domain/item";
import { t } from "@/i18n";

import { createSourcePicks } from "./source-picks";
import { useCookbooks } from "./use-cookbooks";

/**
 * « Ouvrage source » (028 FR-016, FR-020): the ouvrage, then its page. Each choice is saved at
 * once; one toast on closing undoes all of it. What is typed in the search is never saved.
 */
export function RecipeSourceSheet({
  item,
  cookbook,
  open,
  onClose,
}: {
  item: Item;
  /** The recipe's ouvrage; null while this device hasn't received it, undefined until read. */
  cookbook: Cookbook | null | undefined;
  open: boolean;
  onClose(): void;
}): ReactNode {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() => createSourcePicks({ apply, show }));
  const focus = useSheetFocus("source", hasSource(item));
  // The page left with the sheet open is one more way of closing it.
  useEffect(() => () => void picks.closed(), [picks]);

  if (!open) return null;
  return (
    <OpenSourceSheet
      item={item}
      cookbook={cookbook}
      pick={async (edit) => {
        await picks.pick(edit);
        if (edit.owner.kind === "recipe_source") focus.leaves(true);
      }}
      onRemove={async () => {
        await picks.pick(removeCookbookEdit(item.id));
        focus.leaves(false);
      }}
      onClose={() => {
        onClose();
        focus.closed();
        void picks.closed();
      }}
    />
  );
}

/** A text of the sheet: saved when it is left, and when the sheet closes. */
type SheetTextHandle = {
  /** Saved, once written; false when it can't be: it has the focus, and says why. */
  leave(): Promise<boolean>;
};

function OpenSourceSheet({
  item,
  cookbook,
  pick,
  onRemove,
  onClose,
}: {
  item: Item;
  cookbook: Cookbook | null | undefined;
  pick(edit: RecipeSourceEdit): Promise<void>;
  onRemove(): Promise<void>;
  onClose(): void;
}) {
  const cookbooks = useCookbooks();
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const texts = useRef(new Map<string, SheetTextHandle>());

  /** Closed once the words typed are written: a text that can't be saved keeps the sheet open. */
  const closing = useRef(false);
  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    try {
      const saved = await Promise.all([...texts.current.values()].map((text) => text.leave()));
      if (saved.every(Boolean)) onClose();
    } finally {
      closing.current = false;
    }
  };

  /** One choice at a time: a second tap does nothing. */
  const choose = async (task: () => Promise<void>, closes = false) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      await task();
      if (closes) return onClose();
      setQuery("");
      bodyRef.current?.focus();
      bodyRef.current?.scrollIntoView({ block: "start" });
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };

  const text = (key: string) => (handle: SheetTextHandle | null) => {
    if (handle === null) texts.current.delete(key);
    else texts.current.set(key, handle);
  };

  return (
    <Sheet
      open
      onClose={() => void close()}
      title={t("recipe.source.section")}
      testId="recipe-source-sheet"
      initialFocusRef={bodyRef}
    >
      <RecipeSourceBody
        bodyRef={bodyRef}
        chosenId={item.cookbookId}
        chosen={cookbook}
        cookbooks={cookbooks}
        query={query}
        failed={failed}
        onQuery={setQuery}
        onPick={(id) => void choose(() => pick(pickCookbookEdit(item.id, id)))}
        onCreate={(title) => void choose(() => pick(createCookbookEdit(item.id, title)))}
        onRemove={() => void choose(onRemove, true)}
      >
        <SheetText
          ref={text("page")}
          label={t("recipe.source.page")}
          value={item.sourcePage}
          max={RECIPE_SOURCE_PAGE_MAX}
          testId="recipe-source-page"
          onSave={(page) => pick(sourcePageEdit(item.id, page))}
        />
        {cookbook == null ? null : (
          <div
            role="group"
            aria-label={t("recipe.source.shared")}
            className="flex flex-col gap-3 border-t border-trait pt-3"
            data-testid="recipe-source-shared"
          >
            <p aria-hidden className="text-sm text-sourdine">
              {t("recipe.source.shared")}
            </p>
            {/* Another ouvrage has its own: nothing typed for one goes to the next. */}
            <SheetText
              key={`author:${cookbook.id}`}
              ref={text("author")}
              label={t("recipe.source.author")}
              value={cookbook.author}
              max={COOKBOOK_AUTHOR_MAX}
              testId="recipe-source-author"
              onSave={(author) => pick(cookbookEdit(cookbook.id, "author", author))}
            />
            <SheetText
              key={`isbn:${cookbook.id}`}
              ref={text("isbn")}
              label={t("recipe.source.isbn")}
              value={cookbook.isbn}
              max={COOKBOOK_ISBN_MAX}
              testId="recipe-source-isbn"
              onSave={(isbn) => pick(cookbookEdit(cookbook.id, "isbn", isbn))}
            />
          </div>
        )}
      </RecipeSourceBody>
    </Sheet>
  );
}

function SheetText({
  ref,
  label,
  value,
  max,
  testId,
  onSave,
}: {
  ref: Ref<SheetTextHandle>;
  label: string;
  value: string | null;
  max: number;
  testId: string;
  onSave(text: string): Promise<void>;
}) {
  const stored = value ?? "";
  /** Null while nothing was typed: a sync shows. */
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const typed = useRef<string | null>(null);
  const input = useRef<HTMLDivElement>(null);
  const latest = useRef({ stored, onSave });
  latest.current = { stored, onSave };

  const tooLong = (draft?.trim().length ?? 0) > max;

  /** The save in progress, or the last one: false when its words are still to be saved. */
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));

  /** Saves what was typed since the last time. */
  const save = useCallback((): Promise<boolean> => {
    const text = typed.current;
    if (text === null) return saving.current;
    if (text.trim().length > max) return Promise.resolve(false);
    typed.current = null;
    if (text.trim() === latest.current.stored) setDraft(null);
    // Also when it reads as stored: a save in progress may be writing something else.
    saving.current = latest.current.onSave(text).then(
      () => {
        setFailed(false);
        return true;
      },
      () => {
        typed.current ??= text;
        setFailed(true);
        return false;
      },
    );
    return saving.current;
  }, [max]);

  useImperativeHandle(ref, () => ({
    async leave() {
      const saved = await save();
      if (!saved) input.current?.querySelector("input")?.focus();
      return saved;
    },
  }));

  // Read back, unless words were typed meanwhile.
  useEffect(() => {
    if (typed.current === null) setDraft(null);
  }, [stored]);

  // The app in the background, or the page left: nothing typed is lost.
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) void save();
    };
    const onPageHide = () => void save();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
      void save();
    };
  }, [save]);

  return (
    <div ref={input}>
      <TextField
        label={label}
        value={draft ?? stored}
        error={
          tooLong ? t("recipe.source.tooLong", { max }) : failed ? t("edit.failed") : undefined
        }
        autoComplete="off"
        enterKeyHint="done"
        data-testid={testId}
        className="w-full"
        onChange={(event) => {
          typed.current = event.target.value;
          setDraft(event.target.value);
          setFailed(false);
        }}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          // The phone's keyboard goes; the focus stays in the sheet.
          event.currentTarget
            .closest<HTMLElement>("[tabindex='-1']")
            ?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}

const ROW = "flex min-h-14 w-full items-center gap-3 rounded-control px-1 text-left hover:bg-brume";

function CookbookTile({ create = false }: { create?: boolean }) {
  const Icon = create ? Plus : BookOpen;
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-plume-pale text-plume"
    >
      <Icon className="size-[1.125rem]" strokeWidth={1.75} />
    </span>
  );
}

/** What the sheet holds, without state; exported for its test. */
export function RecipeSourceBody({
  bodyRef,
  chosenId,
  chosen,
  cookbooks,
  query,
  failed,
  onQuery,
  onPick,
  onCreate,
  onRemove,
  children,
}: {
  bodyRef?: RefObject<HTMLDivElement | null>;
  chosenId: string | null;
  chosen: Cookbook | null | undefined;
  /** Undefined: not read yet, which isn't « none ». */
  cookbooks: readonly Cookbook[] | undefined;
  query: string;
  failed: boolean;
  onQuery(query: string): void;
  onPick(id: string): void;
  onCreate(title: string): void;
  onRemove(): void;
  /** The page, and what the ouvrage shares: shown once there is one. */
  children?: ReactNode;
}) {
  const listId = useId();
  const all = cookbooks === undefined ? [] : [...cookbooks];
  const found = searchCookbooks(all, query);
  const title = query.trim();
  const create =
    title !== "" && cookbooks !== undefined && exactTitleMatch(all, title) === undefined
      ? title
      : null;

  return (
    <div
      ref={bodyRef}
      // The sheet opens on its titles, not on the keyboard of the search.
      tabIndex={-1}
      role="group"
      aria-label={t("recipe.source.section")}
      // `relative` holds the hidden label: below the fold it would stretch the sheet, and shift it.
      className="relative flex flex-col gap-3 pt-1 outline-none"
    >
      {chosenId === null ? null : (
        <div className="flex flex-col gap-3 border-b border-trait pb-4">
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <CookbookTile />
            <span
              className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]"
              data-testid="recipe-source-chosen"
            >
              {chosen === null ? t("recipe.source.missingCookbook") : chosen?.title}
            </span>
            <Button
              variant="quiet"
              size="sm"
              className="ml-auto"
              data-testid="recipe-source-remove"
              onClick={onRemove}
            >
              {t("recipe.source.remove")}
            </Button>
          </div>
          {children}
        </div>
      )}

      <label className="flex min-h-11 items-center gap-2 rounded-control border border-controle bg-carte px-3 focus-within:outline-2 focus-within:outline-plume">
        <Search className="size-5 shrink-0 text-sourdine" strokeWidth={1.75} aria-hidden />
        <span className="sr-only">{t("recipe.source.search")}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t("recipe.source.search")}
          className="min-h-10 min-w-0 flex-1 bg-transparent text-base outline-none"
          autoComplete="off"
          maxLength={COOKBOOK_TITLE_MAX}
          aria-controls={listId}
          data-testid="recipe-source-search"
        />
      </label>

      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}

      <ul id={listId} aria-label={t("recipe.source.list")} className="flex flex-col">
        {found.map((cookbook) => (
          <li key={cookbook.id}>
            <button
              type="button"
              className={ROW}
              aria-pressed={cookbook.id === chosenId}
              data-testid="recipe-source-option"
              onClick={() => onPick(cookbook.id)}
            >
              <CookbookTile />
              <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                <span className="font-semibold">{cookbook.title}</span>
                {cookbook.author === null ? null : (
                  <span className="text-sm text-sourdine">{cookbook.author}</span>
                )}
              </span>
              {cookbook.id === chosenId ? (
                <Check className="size-5 shrink-0 text-plume" strokeWidth={2.4} aria-hidden />
              ) : null}
            </button>
          </li>
        ))}
        {create === null ? null : (
          <li>
            <button
              type="button"
              className={ROW}
              data-testid="recipe-source-create"
              onClick={() => onCreate(create)}
            >
              <CookbookTile create />
              <span className="min-w-0 flex-1 font-semibold text-plume [overflow-wrap:anywhere]">
                {t("recipe.source.create", { query: create })}
              </span>
            </button>
          </li>
        )}
      </ul>

      <p className="text-sm text-sourdine">{t("recipe.source.help")}</p>
    </div>
  );
}
