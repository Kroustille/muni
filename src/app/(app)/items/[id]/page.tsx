"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Item } from "@/domain/item";
import { collectLibraryTags as collectMovieLibraryTags } from "@/application/movies/movie-library-filters";
import { getItemUseCases } from "@/composition/client";
import { ItemDetailForm } from "@/components/items/ItemDetailForm";
import { libraryEntryForItemType } from "@/components/nav-config";
import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";

export default function ItemDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : null;
  const { deleteWithUndo, isPendingUndo } = useUndoDelete();
  const [item, setItem] = useState<Item | null | undefined>(undefined);
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([]);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;

    void getItemUseCases().then(async (useCases) => {
      const next = await useCases.getItem(id);
      if (cancelled) return;
      if (next === undefined || (next.deletedAt !== null && !isPendingUndo(id))) {
        setItem(null);
        return;
      }
      setItem(next);
    });

    return () => {
      cancelled = true;
    };
  }, [id, isPendingUndo]);

  useEffect(() => {
    if (item?.type !== "movie") {
      setTagSuggestions([]);
      return;
    }
    let cancelled = false;
    void getItemUseCases().then(async (useCases) => {
      const movies = await useCases.listItems("movie");
      if (!cancelled) setTagSuggestions(collectMovieLibraryTags(movies));
    });
    return () => {
      cancelled = true;
    };
  }, [item?.type, item?.id]);

  if (id === null) {
    notFound();
  }

  if (item === undefined) {
    return <main className="p-4" aria-busy="true" />;
  }

  if (item === null) {
    notFound();
  }

  const list = libraryEntryForItemType(item.type);
  const listLabel = t(list.labelKey);

  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <header className="mb-4 flex flex-col gap-1">
        <Link
          href={list.href}
          aria-label={t("nav.backTo").replace("{destination}", listLabel)}
          className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-control pr-3 pl-1 text-sm font-semibold text-plume hover:bg-plume-pale"
        >
          <ChevronLeft className="size-5" strokeWidth={2} aria-hidden />
          {listLabel}
        </Link>
        <h1 className="break-words">{item.title}</h1>
      </header>
      <ItemDetailForm
        key={item.id}
        item={item}
        tagSuggestions={tagSuggestions}
        onSave={async (patch) => {
          const useCases = await getItemUseCases();
          const updated = await useCases.updateItem(id, patch);
          setItem(updated);
          return updated;
        }}
        onDelete={() => void deleteWithUndo(id)}
      />
    </main>
  );
}
