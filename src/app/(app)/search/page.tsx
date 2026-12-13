"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { searchMatchLine } from "@/application/search";
import { domainColor, domainTint, LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { useDebouncedSearch } from "@/components/use-debounced-search";
import {
  getCodeProjectUseCases,
  getPeoplePlacesUseCases,
  getSearchUseCase,
  getSouvenirUseCases,
} from "@/composition/client";
import { searchPeoplePlaces } from "@/application/people-places/people-search";
import { EntityTile } from "@/components/people-places/entity-tile";
import type { NamedEntityKind } from "@/domain/named-entity";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import { searchCodeProjects } from "@/application/code-projects/project-search";
import { ProjectIconTile } from "@/components/code-projects/project-row";
import { projectHref } from "@/components/code-projects/code-projects-format";
import type { CodeProject } from "@/domain/code-project";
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
  // 020 FR-032: projects match by name, in their own « Projets » group.
  const [projects, setProjects] = useState<CodeProject[]>([]);
  // 017 FR-021: people and places match by name, in « Personnes » and « Lieux ».
  const [people, setPeople] = useState<Person[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [searched, setSearched] = useState(false);
  const clear = useCallback(() => {
    setResults([]);
    setSouvenirs([]);
    setProjects([]);
    setPeople([]);
    setPlaces([]);
    setSearched(false);
  }, []);

  const runSearch = useCallback(async (): Promise<void> => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      clear();
      return;
    }
    const search = await getSearchUseCase();
    const next = await search.search(trimmed);
    const peoplePlaces = await getPeoplePlacesUseCases();
    const found = searchPeoplePlaces(trimmed, {
      persons: await peoplePlaces.people.list(),
      places: await peoplePlaces.places.list(),
    });
    // A souvenir's place is a link since 017: the souvenirs at a matching place match too.
    const nextSouvenirs = await (
      await getSouvenirUseCases()
    ).searchSouvenirs(
      trimmed,
      found.places.map((place) => ({ kind: "place", id: place.id })),
    );
    const nextProjects = searchCodeProjects(
      await (await getCodeProjectUseCases()).listProjects(),
      trimmed,
    );
    setResults(next);
    setSouvenirs(nextSouvenirs);
    setProjects(nextProjects);
    setPeople(found.people);
    setPlaces(found.places);
    setSearched(true);
  }, [query, clear]);

  useDebouncedSearch(query, true, runSearch);

  useEffect(() => {
    if (query.trim() === "") clear();
  }, [query, clear]);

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
      {searched &&
      results.length === 0 &&
      souvenirs.length === 0 &&
      projects.length === 0 &&
      people.length === 0 &&
      places.length === 0 ? (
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
      {projects.length > 0 ? (
        <section className="mt-4 flex flex-col gap-2" aria-labelledby="search-projects-title">
          <h2 id="search-projects-title" className="surtitre">
            {t("search.group.codeProjects")}
          </h2>
          <ul className="flex flex-col gap-2" data-testid="search-projects">
            {projects.map((project) => (
              <li
                key={project.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2"
                data-testid="search-result-project"
              >
                <ProjectIconTile size="sm" />
                <div className="min-w-0">
                  <Link
                    href={projectHref(project.id)}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {project.name}
                  </Link>
                  <p className="text-sm text-muted">
                    {project.archivedAt !== null
                      ? t("codeProjects.page.archived")
                      : t("memories.links.kind.code_project")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <EntityGroup kind="person" rows={people} />
      <EntityGroup kind="place" rows={places} />
    </main>
  );
}

/** « Personnes » / « Lieux » results (017 ui-routes § Global search): each row opens the page. */
function EntityGroup({
  kind,
  rows,
}: {
  kind: NamedEntityKind;
  rows: readonly { id: string; name: string }[];
}) {
  if (rows.length === 0) return null;
  const titleId = `search-${kind}-title`;
  return (
    <section className="mt-4 flex flex-col gap-2" aria-labelledby={titleId}>
      <h2 id={titleId} className="surtitre">
        {t(kind === "person" ? "search.group.people" : "search.group.places")}
      </h2>
      <ul
        className="flex flex-col gap-2"
        data-testid={`search-${kind === "person" ? "people" : "places"}`}
      >
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2"
            data-testid={`search-result-${kind}`}
          >
            <EntityTile kind={kind} name={row.name} size="sm" />
            <div className="min-w-0">
              <Link
                href={`/${kind === "person" ? "people" : "places"}/${row.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {row.name}
              </Link>
              <p className="text-sm text-muted">
                {t(kind === "person" ? "memories.links.kind.person" : "memories.links.kind.place")}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
