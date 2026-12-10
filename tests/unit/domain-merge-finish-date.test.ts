import { describe, expect, it } from "vitest";

import { itemWireSchema, type ItemWire } from "@/domain/item";
import { merge } from "@/domain/merge";

const base = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Dune",
  created_at: "2026-01-01T00:00:00.000Z",
  author: null,
  recommended_by: null,
  rating: null,
  notes: null,
  quantity: null,
  checked: false,
  ingredients: null,
  steps: null,
  deleted_at: null,
  server_updated_at: null,
};

const bookWire = (overrides: Partial<ItemWire>): ItemWire =>
  itemWireSchema.parse({
    ...base,
    type: "book",
    status: "read",
    fields_updated_at: {},
    ...overrides,
  });

const filmWire = (overrides: Partial<ItemWire>): ItemWire =>
  itemWireSchema.parse({
    ...base,
    type: "movie",
    status: "watched",
    media_kind: "film",
    fields_updated_at: {},
    ...overrides,
  });

describe("merge: « Terminé quand ? » fields are last-writer-wins per field", () => {
  it("keeps the later answer for a book, on both sides", () => {
    const local = bookWire({
      finished_on: "2019-03-12",
      finish_date_unknown: false,
      fields_updated_at: { finished_on: "2000-0-dev-a", finish_date_unknown: "2000-0-dev-a" },
    });
    const remote = bookWire({
      finished_on: null,
      finish_date_unknown: true,
      fields_updated_at: { finished_on: "3000-0-dev-b", finish_date_unknown: "3000-0-dev-b" },
    });
    for (const merged of [merge(local, remote), merge(remote, local)]) {
      expect(merged.finished_on).toBeNull();
      expect(merged.finish_date_unknown).toBe(true);
      expect(merged.fields_updated_at.finish_date_unknown).toBe("3000-0-dev-b");
    }
  });

  it("carries a film's watched day from another device", () => {
    const local = filmWire({
      watched_at: "2026-12-10",
      fields_updated_at: { watched_at: "2000-0-dev-a" },
    });
    const remote = filmWire({
      watched_at: null,
      finish_date_unknown: true,
      fields_updated_at: { watched_at: "3000-0-dev-b", finish_date_unknown: "3000-0-dev-b" },
    });
    for (const merged of [merge(local, remote), merge(remote, local)]) {
      expect(merged.watched_at).toBeNull();
      expect(merged.finish_date_unknown).toBe(true);
    }
  });
});
