"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { searchIdeaProjectName, searchMatchLine } from "@/application/search";
import {
  domainColor,
  domainTint,
  FEATURE_VISUAL,
  LIST_TYPE_VISUAL,
  type DomainVisual,
} from "@/components/list-type-visual";
import { rowCoverSrc } from "@/components/rows/row-cover";
import { Cover } from "@/components/ui/Cover";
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
  // 024 FR-023: every project on the device, to name a project idea's project.
  const [allProjects, setAllProjects] = useState<CodeProject[]>([]);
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
    const everyProject = await (await getCodeProjectUseCases()).listProjects();
    const nextProjects = searchCodeProjects(everyProject, trimmed);
    setResults(next);
    setSouvenirs(nextSouvenirs);
    setProjects(nextProjects);
    setAllProjects(everyProject);
    setPeople(found.people);
    setPlaces(found.places);
    setSearched(true);
  }, [query, clear]);

  useDebouncedSearch(query, true, runSearch);

  useEffect(() => {
    if (query.trim() === "") clear();
  }, [query, clear]);

  const nothingFound =
    searched &&
    results.length === 0 &&
    souvenirs.length === 0 &&
    projects.length === 0 &&
    people.length === 0 &&
    places.length === 0;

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
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-sourdine"
            strokeWidth={1.75}
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.placeholder")}
            aria-label={t("nav.search")}
            className="min-h-12 w-full rounded-control border border-controle bg-carte py-2 pr-3 pl-10 text-base text-encre placeholder:text-sourdine focus-visible:border-plume"
          />
        </div>
      </form>
      {nothingFound ? <p className="text-sourdine">{t("search.empty")}</p> : null}
      {results.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {results.map((item) => {
            const visual = LIST_TYPE_VISUAL[item.type];
            const title = ideaDisplayTitle(item);
            const projectName = searchIdeaProjectName(item, allProjects);
            return (
              <SearchRow
                key={item.id}
                href={`/items/${item.id}`}
                title={title}
                // 021 FR-025: an idea shows its display title, its tile, and the line that matched.
                match={searchMatchLine(item, query)}
                meta={
                  projectName === null
                    ? t(TYPE_LABEL_KEY[item.type])
                    : t("projectIdeas.search.meta", { name: projectName })
                }
                leading={
                  item.type === "book" || item.type === "movie" ? (
                    <Cover title={title} domain={visual.domain} src={rowCoverSrc(item)} size="s" />
                  ) : (
                    <DomainTile visual={visual} />
                  )
                }
                dataAttributes={{ "data-type": item.type }}
              />
            );
          })}
        </ul>
      ) : null}
      {souvenirs.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2" data-testid="search-souvenirs">
          {souvenirs.map((souvenir) => (
            <SearchRow
              key={souvenir.id}
              href={`/souvenirs/${souvenir.id}`}
              title={souvenir.title}
              meta={t("memories.search.kind")}
              leading={<DomainTile visual={FEATURE_VISUAL.souvenirs} />}
            />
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
              <SearchRow
                key={project.id}
                href={projectHref(project.id)}
                title={project.name}
                meta={
                  project.archivedAt !== null
                    ? t("codeProjects.page.archived")
                    : t("memories.links.kind.code_project")
                }
                leading={<ProjectIconTile size="sm" />}
                dataAttributes={{ "data-testid": "search-result-project" }}
              />
            ))}
          </ul>
        </section>
      ) : null}
      <EntityGroup kind="person" rows={people} />
      <EntityGroup kind="place" rows={places} />
    </main>
  );
}

/** A domain icon on its tint, the size of a small cover's width (ideas, music, recipes…). */
function DomainTile({ visual }: { visual: DomainVisual }) {
  const Icon = visual.icon;
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
      style={{ backgroundColor: domainTint(visual.domain, 16), color: domainColor(visual.domain) }}
    >
      <Icon className="size-[18px]" strokeWidth={1.9} />
    </span>
  );
}

/**
 * One result (016 « Result row »): the whole row opens the page — cover or tile, title, the line
 * that matched, the kind, a chevron.
 */
function SearchRow({
  href,
  title,
  match = null,
  meta,
  leading,
  dataAttributes = {},
}: {
  href: string;
  title: string;
  match?: string | null;
  meta: string;
  leading: ReactNode;
  dataAttributes?: Record<`data-${string}`, string>;
}) {
  return (
    <li {...dataAttributes}>
      <Link
        href={href}
        className="flex min-h-14 items-center gap-3 rounded-card border border-trait bg-carte px-3 py-2 transition-colors duration-150 hover:border-sourdine"
      >
        <span className="flex w-9 shrink-0 justify-center">{leading}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 font-semibold text-encre">{title}</span>
          {match !== null ? <span className="line-clamp-1 text-sm text-encre">{match}</span> : null}
          <span className="text-sm text-sourdine">{meta}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-sourdine" strokeWidth={1.75} aria-hidden />
      </Link>
    </li>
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
          <SearchRow
            key={row.id}
            href={`/${kind === "person" ? "people" : "places"}/${row.id}`}
            title={row.name}
            meta={t(kind === "person" ? "memories.links.kind.person" : "memories.links.kind.place")}
            leading={<EntityTile kind={kind} name={row.name} size="sm" />}
            dataAttributes={{ "data-testid": `search-result-${kind}` }}
          />
        ))}
      </ul>
    </section>
  );
}
