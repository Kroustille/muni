"use client";

import { notFound, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Item, ItemPatch, ItemType } from "@/domain/item";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useIdeaProject } from "@/components/ideas/use-idea-project";
import { libraryEntryForItemType } from "@/components/nav-config";
import { useHideBottomNav } from "@/components/nav-visibility";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";
import { detailBackTarget } from "./detail-back-target";
import { isDirectItemType } from "./direct-types";
import { DiscardSheet } from "./discard-sheet";
import { IdeaEditMode, IdeaReadView } from "./idea-detail";
import { ItemDetailForm } from "./ItemDetailForm";
import { ItemGone } from "./item-gone";
import { ItemReadView } from "./item-read-view";
import { useItem, useTagSuggestions } from "./use-item";
import { WorkReadView } from "./work-read-view";

type Mode = "read" | "edit";

/**
 * Edit mode lives on the same route (`?edit=1`, 016 FR-034). The URL is changed with the native
 * History API, which the App Router follows without a server round trip, so « Modifier » also
 * works offline. Leaving with unsaved changes (Annuler or the browser's back) asks first.
 */
function useEditMode(dirty: boolean) {
  const pathname = usePathname();
  const urlEditing = useSearchParams().get("edit") === "1";
  const [mode, setMode] = useState<Mode>(urlEditing ? "edit" : "read");
  const [guardOpen, setGuardOpen] = useState(false);
  const pushed = useRef(false);
  const leaving = useRef(false);
  const modeRef = useRef(mode);
  const dirtyRef = useRef(dirty);

  useEffect(() => {
    modeRef.current = mode;
    dirtyRef.current = dirty;
  });

  useEffect(() => {
    if (urlEditing) {
      setMode("edit");
      return;
    }
    const intended = leaving.current;
    leaving.current = false;
    if (modeRef.current === "edit" && dirtyRef.current && !intended) {
      // Browser back with unsaved changes: put the edit entry back and ask.
      window.history.pushState(null, "", `${pathname}?edit=1`);
      pushed.current = true;
      setGuardOpen(true);
      return;
    }
    setMode("read");
  }, [urlEditing, pathname]);

  useEffect(() => {
    if (mode !== "edit" || !dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [mode, dirty]);

  const enter = useCallback(() => {
    pushed.current = true;
    setMode("edit");
    window.history.pushState(null, "", `${pathname}?edit=1`);
  }, [pathname]);

  const leave = useCallback(() => {
    leaving.current = true;
    setGuardOpen(false);
    setMode("read");
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", pathname);
    }
  }, [pathname]);

  return { mode, enter, leave, guardOpen, setGuardOpen };
}

const PAGE = "mx-auto w-full max-w-2xl px-4 pt-2 pb-8";

/** An item's page: edited where it is read (028), or read then « Modifier » until stage 3. */
export function ItemDetailScreen({ id }: { id: string }) {
  const state = useItem(id);
  const { item, deleted, deletedMeanwhile } = state;

  if (item === undefined) return <main className="p-4" aria-busy="true" />;
  if (item === null) {
    if (deleted === null || !isDirectItemType(deleted.type)) notFound();
    return (
      <main className={PAGE}>
        <ListBackLink type={deleted.type} />
        <ItemGone id={id} deletedMeanwhile={deletedMeanwhile} otherwise={<NotFound />} />
      </main>
    );
  }
  return isDirectItemType(item.type) ? (
    <DirectItemPage item={item} reload={state.reload} />
  ) : (
    <FormItemPage item={item} save={state.save} reload={state.reload} />
  );
}

function NotFound(): never {
  notFound();
}

function ListBackLink({ type }: { type: ItemType }) {
  const { href, labelKey } = libraryEntryForItemType(type);
  return <DetailBackLink href={href} label={t(labelKey)} />;
}

/** A book, a film or a series: no « Modifier », and an old `?edit=1` address loses it (FR-036). */
function DirectItemPage({ item, reload }: { item: Item; reload(): Promise<void> }) {
  const { deleteWithUndo } = useUndoDelete();
  const router = useRouter();
  const tagSuggestions = useTagSuggestions(item);
  useWithoutEditParameter();
  return (
    <main className={PAGE} data-testid="item-page" data-editing="direct">
      <div className="mb-2">
        <ListBackLink type={item.type} />
      </div>
      <WorkReadView
        item={item}
        tagSuggestions={tagSuggestions}
        onReload={reload}
        onDelete={() => {
          const { href } = libraryEntryForItemType(item.type);
          void deleteWithUndo(item.id).then(() => router.push(href));
        }}
      />
    </main>
  );
}

function useWithoutEditParameter(): void {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const kept = new URLSearchParams(search);
    if (!kept.has("edit")) return;
    kept.delete("edit");
    const query = kept.size === 0 ? "" : `?${kept}`;
    // The browser's own History API: no request, so it works offline too.
    window.history.replaceState(null, "", `${pathname}${query}${window.location.hash}`);
  }, [pathname, search]);
}

function FormItemPage({
  item,
  save,
  reload,
}: {
  item: Item;
  save(patch: ItemPatch): Promise<Item>;
  reload(): Promise<void>;
}) {
  const [dirty, setDirty] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const { mode, enter, leave, guardOpen, setGuardOpen } = useEditMode(dirty);
  const { deleteWithUndo } = useUndoDelete();
  const router = useRouter();
  // 024: a project idea goes back to its project; read once, shared with its project line.
  const ideaProject = useIdeaProject(item.projectId ?? null, item.type === "idea");

  const back = detailBackTarget(item, ideaProject);
  // After « Supprimer »: where the back link goes (a project idea's project), else the typed list.
  const afterDeleteHref = back?.href ?? libraryEntryForItemType(item.type).href;

  if (mode === "edit" && item.type === "idea") {
    // 021 FR-027: an idea is edited as one text area.
    return (
      <IdeaEditMode
        item={item}
        onDirtyChange={setDirty}
        onSaved={() => {
          setDirty(false);
          setSavedNotice(true);
          leave();
        }}
        onCancel={() => (dirty ? setGuardOpen(true) : leave())}
        guardOpen={guardOpen}
        onKeepEditing={() => setGuardOpen(false)}
        onDiscard={() => {
          setDirty(false);
          leave();
        }}
      />
    );
  }

  if (mode === "edit") {
    return (
      <ItemEditMode
        item={item}
        onSave={save}
        onDirtyChange={setDirty}
        onSaved={() => {
          setDirty(false);
          setSavedNotice(true);
          leave();
        }}
        onCancel={() => (dirty ? setGuardOpen(true) : leave())}
        guardOpen={guardOpen}
        onKeepEditing={() => setGuardOpen(false)}
        onDiscard={() => {
          setDirty(false);
          leave();
        }}
      />
    );
  }

  return (
    <main className={PAGE} data-testid="item-page" data-editing="form">
      {/* Wraps at 200 % text on a narrow screen (021 T2153) instead of pushing « Modifier » off. */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {back !== null ? (
          <DetailBackLink href={back.href} label={back.label} />
        ) : (
          // The project is still being read: hold the link's place rather than flash « Idées ».
          <span aria-hidden className="min-h-11" data-testid="detail-back-pending" />
        )}
        <Button
          variant="quiet"
          size="sm"
          onClick={() => {
            setSavedNotice(false);
            enter();
          }}
          data-testid="detail-edit"
        >
          {t("action.edit")}
        </Button>
      </div>
      <p
        role="status"
        data-testid="item-save-status"
        className={savedNotice ? "mb-3 text-sm font-medium text-sourdine" : "sr-only"}
      >
        {savedNotice ? t("item.saved") : null}
      </p>
      {item.type === "idea" ? (
        <IdeaReadView
          item={item}
          ideaProject={ideaProject}
          onDelete={() => {
            void deleteWithUndo(item.id).then(() => router.push(afterDeleteHref));
          }}
        />
      ) : (
        <ItemReadView
          item={item}
          onSave={save}
          onEdit={enter}
          onReload={() => void reload()}
          onDelete={() => {
            void deleteWithUndo(item.id).then(() => router.push(afterDeleteHref));
          }}
        />
      )}
    </main>
  );
}

type ItemEditModeProps = {
  item: Item;
  onSave: (patch: ItemPatch) => Promise<Item>;
  onSaved: (item: Item) => void;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  guardOpen: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
};

/** Full form with a sticky Annuler / Enregistrer bar; the bottom bar is hidden meanwhile. */
function ItemEditMode({
  item,
  onSave,
  onSaved,
  onDirtyChange,
  onCancel,
  guardOpen,
  onKeepEditing,
  onDiscard,
}: ItemEditModeProps) {
  useHideBottomNav(true);
  const formId = useId();

  return (
    <>
      <main
        className="mx-auto w-full max-w-2xl px-4 pt-4 pb-6"
        data-testid="item-page"
        data-editing="form"
      >
        <h1 className="mb-4 text-xl break-words">{t("detail.editTitle", { title: item.title })}</h1>
        <ItemDetailForm
          key={item.id}
          formId={formId}
          item={item}
          onSave={onSave}
          onSaved={onSaved}
          onDirtyChange={onDirtyChange}
        />
      </main>
      <div
        className="sticky bottom-0 z-20 border-t border-trait bg-carte px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        data-testid="detail-edit-bar"
        data-action-bar=""
      >
        <div className="mx-auto flex w-full max-w-2xl gap-3">
          <Button variant="secondary" className="flex-1" onClick={onCancel}>
            {t("action.cancel")}
          </Button>
          <Button type="submit" form={formId} className="flex-1">
            {t("action.save")}
          </Button>
        </div>
      </div>
      <DiscardSheet open={guardOpen} onKeepEditing={onKeepEditing} onDiscard={onDiscard} />
    </>
  );
}
