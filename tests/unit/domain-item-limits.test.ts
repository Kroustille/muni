import { describe, expect, it } from "vitest";

import { safeExternalUrl } from "@/domain/external-url";
import {
  ITEM_TEXT_MAX_LENGTH,
  ITEM_TITLE_MAX_LENGTH,
  itemLengthIssue,
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  type NewItemInput,
} from "@/domain/item";

const base = (overrides: Partial<NewItemInput> = {}): NewItemInput => ({
  id: "11111111-1111-4111-8111-111111111111",
  type: "recipe",
  title: "Tarte",
  createdAt: "2026-01-01T10:00:00.000Z",
  ...overrides,
});

const long = (length: number) => "a".repeat(length);

describe("item text caps", () => {
  it("accepts a title and texts right at the caps", () => {
    const item = newItem(
      base({
        title: long(ITEM_TITLE_MAX_LENGTH),
        notes: long(ITEM_TEXT_MAX_LENGTH),
        steps: [long(ITEM_TEXT_MAX_LENGTH / 2), long(ITEM_TEXT_MAX_LENGTH / 2)],
        ingredients: [{ quantity: "", name: long(ITEM_TEXT_MAX_LENGTH) }],
      }),
    );
    expect(item.title).toHaveLength(500);
  });

  it("rejects a title over 500 characters", () => {
    expect(() => newItem(base({ title: long(501) }))).toThrow();
  });

  it("rejects free text over 50 000 characters", () => {
    expect(() => newItem(base({ notes: long(50_001) }))).toThrow();
    expect(() =>
      newItem(base({ type: "book", synopsis: long(50_001) })),
    ).toThrow();
    expect(() =>
      newItem(base({ type: "movie", director: long(50_001) })),
    ).toThrow();
  });

  it("caps steps and ingredients by their total length, so many short entries cannot pile up", () => {
    expect(() =>
      newItem(base({ steps: Array.from({ length: 51 }, () => long(1_000)) })),
    ).toThrow();
    expect(() =>
      newItem(
        base({
          ingredients: Array.from({ length: 26 }, () => ({ quantity: long(1_000), name: long(1_000) })),
        }),
      ),
    ).toThrow();
  });

  it("caps tag-like lists by their total length", () => {
    expect(() =>
      newItem(base({ type: "book", tags: Array.from({ length: 26 }, () => long(2_000)) })),
    ).toThrow();
  });

  it("rejects an over-long row pushed through sync", () => {
    const wire = itemToWire(newItem(base()));
    expect(itemWireSchema.safeParse({ ...wire, notes: long(50_001) }).success).toBe(false);
    expect(itemWireSchema.safeParse({ ...wire, title: long(501) }).success).toBe(false);
  });

  it("names the kind of overflow for the form message", () => {
    expect(itemLengthIssue({ title: long(501) })).toBe("title");
    expect(itemLengthIssue({ title: `  ${long(500)}  ` })).toBeNull();
    expect(itemLengthIssue({ notes: long(50_001) })).toBe("text");
    expect(itemLengthIssue({ steps: [long(30_000), long(30_000)] })).toBe("text");
    expect(itemLengthIssue({ ingredients: [{ quantity: long(30_000), name: long(30_000) }] })).toBe(
      "text",
    );
    expect(itemLengthIssue({ tags: [long(50_001)] })).toBe("text");
    expect(itemLengthIssue({ title: "Tarte", notes: "Bonne", steps: ["Cuire"] })).toBeNull();
  });

  it("checks the merged item on update too", () => {
    const item = newItem(base());
    expect(() => updateItem(item, { notes: long(50_001) })).toThrow();
  });
});

describe("external links", () => {
  it.each([
    ["https://open.spotify.com/track/1", "https://open.spotify.com/track/1"],
    [" http://soundcloud.com/a ", "http://soundcloud.com/a"],
  ])("keeps the web link %j", (raw, expected) => {
    expect(safeExternalUrl(raw)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//evil.example",
    "not a url",
    "",
    null,
    undefined,
  ])("refuses %j", (raw) => {
    expect(safeExternalUrl(raw)).toBeNull();
  });

  it("only stores web links for Spotify, SoundCloud and streaming providers", () => {
    const track = base({ type: "music_track", title: "Song", artist: "Someone" });
    expect(() => newItem({ ...track, spotifyUrl: "javascript:alert(1)" })).toThrow();
    expect(() => newItem({ ...track, soundcloudUrl: "javascript:alert(1)" })).toThrow();
    const movie = base({ type: "movie", title: "Film" });
    expect(() =>
      newItem({ ...movie, streamingProviders: [{ name: "X", url: "javascript:alert(1)" }] }),
    ).toThrow();
    expect(
      newItem({ ...movie, streamingProviders: [{ name: "X", url: "https://x.example/f" }] })
        .streamingProviders,
    ).toEqual([{ name: "X", url: "https://x.example/f" }]);
  });
});
