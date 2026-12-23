"use client";

import { notFound, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { Item } from "@/domain/item";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useIdeaProject } from "@/components/ideas/use-idea-project";
import { libraryEntryForItemType } from "@/components/nav-config";
import { useUndoDelete } from "@/components/UndoToast";
import { detailBackTarget, type DetailBackTarget } from "./detail-back-target";
import { DirectPage } from "./direct-page";
import { ItemGone } from "./item-gone";
import { useItem } from "./use-item";

const PAGE = "mx-auto w-full max-w-2xl px-4 pt-2 pb-8";

/** An item's page, edited where it is read (028). */
export function ItemDetailScreen({ id }: { id: string }) {
  const { item, deleted, deletedMeanwhile, reload } = useItem(id);

  if (item === undefined) return <main className="p-4" aria-busy="true" />;
  if (item === null) {
    if (deleted === null) notFound();
    return <GoneItemPage item={deleted} deletedMeanwhile={deletedMeanwhile} />;
  }
  return <ItemPage item={item} reload={reload} />;
}

function NotFound(): never {
  notFound();
}

function GoneItemPage({ item, deletedMeanwhile }: { item: Item; deletedMeanwhile: boolean }) {
  return (
    <main className={PAGE}>
      <ItemBackLink back={useBackTarget(item)} />
      <ItemGone item={item} deletedMeanwhile={deletedMeanwhile} otherwise={<NotFound />} />
    </main>
  );
}

/** Where the page goes back to: a project idea's project (024), else the typed list. */
function useBackTarget(item: Item): DetailBackTarget | null {
  return detailBackTarget(item, useIdeaProject(item.projectId ?? null, item.type === "idea"));
}

function ItemBackLink({ back }: { back: DetailBackTarget | null }) {
  // The project is still being read: hold the link's place rather than flash « Idées ».
  if (back === null) {
    return <span aria-hidden className="inline-flex min-h-11" data-testid="detail-back-pending" />;
  }
  return <DetailBackLink href={back.href} label={back.label} />;
}

/** An old `?edit=1` address loses it (FR-036). */
function ItemPage({ item, reload }: { item: Item; reload(): Promise<void> }) {
  const { deleteWithUndo } = useUndoDelete();
  const router = useRouter();
  const back = useBackTarget(item);
  useWithoutEditParameter();
  return (
    <main className={PAGE} data-testid="item-page" data-editing="direct">
      <div className="mb-2">
        <ItemBackLink back={back} />
      </div>
      <DirectPage
        item={item}
        headingLevel={1}
        onReload={reload}
        onDelete={() => {
          const href = back?.href ?? libraryEntryForItemType(item.type).href;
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
