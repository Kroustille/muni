"use client";

import { suggestMovies } from "@/application/movies/recommendations";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { usePersonNames } from "@/components/people-places/use-person-names";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { cardClasses } from "@/components/ui/Card";

export type MovieRecommendationsProps = {
  libraryMovies: readonly Item[];
  onSelect?: (id: string) => void;
};

export function MovieRecommendations({ libraryMovies, onSelect }: MovieRecommendationsProps) {
  const nameOf = usePersonNames();
  const suggestions = suggestMovies(libraryMovies).map((movie) => withPersonNames(movie, nameOf));
  if (suggestions.length < 3) return null;

  return (
    <section className={cardClasses({ className: "mb-6" })}>
      <h2 className="mb-3 text-lg">{t("movies.discovery.recommendations")}</h2>
      <ul className="flex flex-col gap-2">
        {suggestions.map((movie) => (
          <li key={movie.id}>
            <button
              type="button"
              className="min-h-11 w-full rounded-control border border-trait px-3 py-2 text-left text-sm hover:bg-brume"
              onClick={() => onSelect?.(movie.id)}
            >
              <span className="font-medium">{movie.title}</span>
              {movie.recommendedBy ? (
                <span className="block text-sourdine">{movie.recommendedBy}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
