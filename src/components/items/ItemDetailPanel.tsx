"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIdeaProject } from "@/components/ideas/use-idea-project";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { IdeaReadView } from "./idea-detail";
import { ItemReadView } from "./item-read-view";
import { useItem } from "./use-item";

export type ItemDetailPanelProps = {
  itemId: string;
  onUpdated?: () => void;
  /** After « Supprimer » (the undo toast is shown by the shell). */
  onDeleted?: () => void;
};

/** Desktop list + detail split: the read view; « Modifier » opens the page in edit mode. */
export function ItemDetailPanel({ itemId, onUpdated, onDeleted }: ItemDetailPanelProps) {
  const { deleteWithUndo } = useUndoDelete();
  const { item, save, reload } = useItem(itemId, onUpdated);
  const router = useRouter();
  const ideaProject = useIdeaProject(item?.projectId ?? null, item?.type === "idea");
  const editHref = `/items/${itemId}?edit=1`;

  if (item === undefined) {
    return (
      <div className="p-4 text-sm text-sourdine" aria-busy="true">
        {t("action.loading")}
      </div>
    );
  }

  if (item === null) {
    return <p className="p-4 text-sm text-sourdine">{t("item.notFound")}</p>;
  }

  return (
    <div
      className="max-h-[calc(100vh-8rem)] overflow-y-auto p-4"
      data-testid="item-page"
      data-editing="form"
    >
      <div className="mb-2 flex justify-end">
        <Link
          href={editHref}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
          data-testid="detail-edit"
        >
          {t("action.edit")}
        </Link>
      </div>
      {item.type === "idea" ? (
        <IdeaReadView
          key={item.id}
          item={item}
          ideaProject={ideaProject}
          headingLevel={2}
          onDelete={() => void deleteWithUndo(itemId).then(() => onDeleted?.())}
        />
      ) : (
        <ItemReadView
          key={item.id}
          item={item}
          headingLevel={2}
          onSave={save}
          onReload={() => void reload()}
          onEdit={() => router.push(editHref)}
          onDelete={() => void deleteWithUndo(itemId).then(() => onDeleted?.())}
        />
      )}
    </div>
  );
}
