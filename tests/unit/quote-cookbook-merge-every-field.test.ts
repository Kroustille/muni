import { describe, expect, it } from "vitest";

import { bookQuoteWireSchema, mergeBookQuote, type BookQuoteWire } from "@/domain/book-quote";
import { cookbookWireSchema, mergeCookbook, type CookbookWire } from "@/domain/cookbook";
import { mergeMovieQuote, movieQuoteWireSchema, type MovieQuoteWire } from "@/domain/movie-quote";

/**
 * Quotes and cookbooks merge every field a person edits by its own stamp, like items. The fields
 * are read from each wire schema: a field added to one fails here until its merge resolves it.
 */

/** Keys set once at creation, or sync metadata: never edited, so never merged. */
const NOT_EDITED = [
  "id",
  "book_item_id",
  "movie_item_id",
  "created_at",
  "fields_updated_at",
  "server_updated_at",
];

const BASE = "1767261600000-0-device-a";
const OLDER = "1767261630000-0-device-a";
const NEWER = "1767261660000-0-device-b";

type Wire = { fields_updated_at: Record<string, string> } & Record<string, unknown>;

const tables = [
  {
    name: "book quote",
    shape: bookQuoteWireSchema.shape,
    merge: (a: Wire, b: Wire) => mergeBookQuote(a as BookQuoteWire, b as BookQuoteWire) as Wire,
  },
  {
    name: "movie quote",
    shape: movieQuoteWireSchema.shape,
    merge: (a: Wire, b: Wire) => mergeMovieQuote(a as MovieQuoteWire, b as MovieQuoteWire) as Wire,
  },
  {
    name: "cookbook",
    shape: cookbookWireSchema.shape,
    merge: (a: Wire, b: Wire) => mergeCookbook(a as CookbookWire, b as CookbookWire) as Wire,
  },
];

const cases = tables.flatMap((table) =>
  Object.keys(table.shape)
    .filter((field) => !NOT_EDITED.includes(field))
    .map((field) => [table.name, field, table] as const),
);

function withField(field: string, value: unknown, stamp: string): Wire {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    created_at: "2026-01-01T10:00:00.000Z",
    server_updated_at: null,
    [field]: value,
    fields_updated_at: { title: BASE, [field]: stamp },
  };
}

describe("quote and cookbook merges: every edited field", () => {
  it("reads the edited fields from the wire schemas", () => {
    expect(cases.map(([name, field]) => `${name}.${field}`)).toEqual(
      expect.arrayContaining(["book quote.text", "movie quote.context", "cookbook.title"]),
    );
  });

  it.each(cases)("%s.%s: the device that changed it last wins", (_name, field, table) => {
    const older = withField(field, `older ${field}`, OLDER);
    const newer = withField(field, `newer ${field}`, NEWER);

    for (const merged of [table.merge(older, newer), table.merge(newer, older)]) {
      expect(merged[field]).toBe(`newer ${field}`);
      expect(merged.fields_updated_at[field]).toBe(NEWER);
    }
  });
});
