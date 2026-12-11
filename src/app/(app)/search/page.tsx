"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { searchMatchLine } from "@/application/search";
import { domainColor, domainTint, LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { useDebouncedSearch } from "@/components/use-debounced-search";
import { getSearchUseCase, getSouvenirUseCases } from "@/composition/client";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item, ItemType } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";
import { t, type MessageKey } from "@/i18n";

const TYPE_LABEL_KEY: Record<ItemType, MessageKey> = {
  shopping: "type.shopping",
  book: "type.book",
  movie: "type.movie",
  recipe: "type.recipe",
  music_artist: "type.music_artist",
  music_track: "type.music_track",
  idea: "type.idea",
};

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Item[]>([]);
  // 015 FR-006: souvenirs match by title and place.
  const [souvenirs, setSouvenirs] = useState<Souvenir[]>([]);
  const [searched, setSearched] = useState(false);

  const runSearch = useCallback(async (): Promise<void> => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setResults([]);
      setSouvenirs([]);
      setSearched(false);
      return;
    }
    const search = await getSearchUseCase();
    const next = await search.search(trimmed);
    const nextSouvenirs = await (await getSouvenirUseCases()).searchSouvenirs(trimmed);
    setResults(next);
    setSouvenirs(nextSouvenirs);
    setSearched(true);
  }, [query]);

  useDebouncedSearch(query, true, runSearch);

  useEffect(() => {
    if (query.trim() === "") {
      setResults([]);
      setSouvenirs([]);
      setSearched(false);
    }
  }, [query]);

  return (
    <main className="mx-auto w-full max-w-xl p-4 md:max-w-4xl">
      <h1 className="mb-4">{t("nav.search")}</h1>
      <form
        className="mb-4"
        onSubmit={(event) => {
          event.preventDefault();
          void runSearch();
        }}
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.placeholder")}
            className="min-h-11 w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-10 text-foreground"
          />
        </div>
      </form>
      {searched && results.length === 0 && souvenirs.length === 0 ? (
        <p className="text-muted">{t("search.empty")}</p>
      ) : null}
      {results.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {results.map((item) => {
            // 021 FR-025: an idea shows its display title, its tile, and the line that matched.
            const matchLine = searchMatchLine(item, query);
            const visual = LIST_TYPE_VISUAL[item.type];
            const Icon = visual.icon;
            return (
              <li
                key={item.id}
                data-type={item.type}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2"
              >
                {item.type === "idea" ? (
                  <span
                    aria-hidden
                    className="mt-0.5 flex size-[34px] shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                      backgroundColor: domainTint(visual.domain, 16),
                      color: domainColor(visual.domain),
                    }}
                  >
                    <Icon className="size-[18px]" strokeWidth={1.9} />
                  </span>
                ) : null}
                <div className="min-w-0">
                  <Link
                    href={`/items/${item.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {ideaDisplayTitle(item)}
                  </Link>
                  {matchLine !== null ? (
                    <p className="line-clamp-1 text-sm text-encre">{matchLine}</p>
                  ) : null}
                  <p className="text-sm text-muted">{t(TYPE_LABEL_KEY[item.type])}</p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {souvenirs.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2" data-testid="search-souvenirs">
          {souvenirs.map((souvenir) => (
            <li key={souvenir.id} className="rounded-xl border border-border bg-surface px-3 py-2">
              <Link
                href={`/souvenirs/${souvenir.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {souvenir.title}
              </Link>
              <p className="text-sm text-muted">{t("memories.search.kind")}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
