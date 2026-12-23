"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIdeaProject } from "@/components/ideas/use-idea-project";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { isDirectItemType } from "./direct-types";
import { IdeaReadView } from "./idea-detail";
import { ItemGone } from "./item-gone";
import { ItemReadView } from "./item-read-view";
import { useItem, useTagSuggestions } from "./use-item";
import { WorkReadView } from "./work-read-view";

const PANEL = "max-h-[calc(100vh-8rem)] overflow-y-auto p-4";

export type ItemDetailPanelProps = {
  itemId: string;
  onUpdated?: () => void;
  /** After « Supprimer » (the undo toast is shown by the shell). */
  onDeleted?: () => void;
};

/**
 * Desktop list + detail split. A book or a film is edited here as on its page (028 FR-038); for the
 * other types, « Modifier » opens the page in edit mode.
 */
export function ItemDetailPanel({ itemId, onUpdated, onDeleted }: ItemDetailPanelProps) {
  const { deleteWithUndo } = useUndoDelete();
  const { item, deleted, deletedMeanwhile, save, reload } = useItem(itemId, onUpdated);
  const router = useRouter();
  const ideaProject = useIdeaProject(item?.projectId ?? null, item?.type === "idea");
  const tagSuggestions = useTagSuggestions(item);
  const pageHref = `/items/${itemId}`;
  const editHref = `${pageHref}?edit=1`;

  if (item === undefined) {
    return (
      <div className="p-4 text-sm text-sourdine" aria-busy="true">
        {t("action.loading")}
      </div>
    );
  }

  if (item === null) {
    const notFound = <p className="p-4 text-sm text-sourdine">{t("item.notFound")}</p>;
    return deleted !== null && isDirectItemType(deleted.type) ? (
      <ItemGone
        key={itemId}
        id={itemId}
        deletedMeanwhile={deletedMeanwhile}
        otherwise={notFound}
      />
    ) : (
      notFound
    );
  }

  const remove = () => void deleteWithUndo(item.id).then(() => onDeleted?.());

  if (isDirectItemType(item.type)) {
    return (
      <div className={PANEL} data-testid="item-page" data-editing="direct">
        <PanelLink href={pageHref} label={t("edit.openPage")} testId="detail-open-page" />
        <WorkReadView
          item={item}
          tagSuggestions={tagSuggestions}
          headingLevel={2}
          onReload={reload}
          onDelete={remove}
        />
      </div>
    );
  }

  return (
    <div className={PANEL} data-testid="item-page" data-editing="form">
      <PanelLink href={editHref} label={t("action.edit")} testId="detail-edit" />
      {item.type === "idea" ? (
        <IdeaReadView
          key={item.id}
          item={item}
          ideaProject={ideaProject}
          headingLevel={2}
          onDelete={remove}
        />
      ) : (
        <ItemReadView
          key={item.id}
          item={item}
          headingLevel={2}
          onSave={save}
          onReload={() => void reload()}
          onEdit={() => router.push(editHref)}
          onDelete={remove}
        />
      )}
    </div>
  );
}

function PanelLink({ href, label, testId }: { href: string; label: string; testId: string }) {
  return (
    <div className="mb-2 flex justify-end">
      <Link
        href={href}
        className={buttonClasses({ variant: "quiet", size: "sm" })}
        data-testid={testId}
      >
        {label}
      </Link>
    </div>
  );
}
