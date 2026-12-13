import { describe, expect, it } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import { celebrationPresence } from "@/components/celebration/celebration-presence";

const book: Celebration = {
  key: "book_read:a",
  kind: "book_read",
  title: "L'Anomalie",
  target: { kind: "item", id: "a" },
  line: null,
};

describe("celebration presence", () => {
  it("shows the current celebration", () => {
    expect(celebrationPresence({ current: book, last: null, blocked: false })).toEqual({
      shown: book,
      leaving: false,
    });
  });

  it("fades the last one out once it ended", () => {
    expect(celebrationPresence({ current: null, last: book, blocked: false })).toEqual({
      shown: book,
      leaving: true,
    });
  });

  it("shows nothing at all while an undo toast or a sheet holds the screen", () => {
    // Arrived in the same moment as the undo toast: never rendered, not even fading out.
    expect(celebrationPresence({ current: book, last: null, blocked: true })).toEqual({
      shown: null,
      leaving: false,
    });
    // Stepped aside for it: it comes back whole later, so there is nothing to fade.
    expect(celebrationPresence({ current: null, last: book, blocked: true })).toEqual({
      shown: null,
      leaving: false,
    });
  });

  it("shows nothing when there is nothing to show", () => {
    expect(celebrationPresence({ current: null, last: null, blocked: false })).toEqual({
      shown: null,
      leaving: false,
    });
  });
});
