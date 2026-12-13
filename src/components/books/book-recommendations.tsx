"use client";

import { suggestBooks } from "@/application/books/recommendations";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { cardClasses } from "@/components/ui/Card";

export type BookRecommendationsProps = {
  libraryBooks: readonly Item[];
  onSelect?: (id: string) => void;
};

export function BookRecommendations({ libraryBooks, onSelect }: BookRecommendationsProps) {
  const suggestions = suggestBooks(libraryBooks);
  if (suggestions.length < 3) return null;

  return (
    <section className={cardClasses({ className: "mb-6" })}>
      <h2 className="mb-3 text-lg">{t("books.discovery.recommendations")}</h2>
      <ul className="flex flex-col gap-2">
        {suggestions.map((book) => (
          <li key={book.id}>
            <button
              type="button"
              className="min-h-11 w-full rounded-control border border-trait px-3 py-2 text-left text-sm hover:bg-brume"
              onClick={() => onSelect?.(book.id)}
            >
              <span className="font-medium">{book.title}</span>
              {book.author ? <span className="block text-sourdine">{book.author}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
