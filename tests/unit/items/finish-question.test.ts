import { describe, expect, it } from "vitest";

import {
  finishQuestion,
  type FinishQuestion,
  type FinishQuestionEvent,
} from "@/components/items/finish-question";

/** 028, 2026-12-23: « Terminé quand ? » shows right after « Lu », then folds for good. */
const after = (...events: FinishQuestionEvent[]): FinishQuestion =>
  events.reduce(finishQuestion, "folded");

describe("« Terminé quand ? » on the page", () => {
  it("shows once « Lu » is touched, and not on a book already read", () => {
    expect(after()).toBe("folded");
    expect(after("finished_here")).toBe("asked");
  });

  it("folds once another field was opened, when that one closes: nothing moves under the finger", () => {
    expect(after("finished_here", "field_opened")).toBe("leaving");
    expect(after("finished_here", "field_opened", "field_closed")).toBe("folded");
  });

  it("stays when the field left was already open before « Lu »", () => {
    expect(after("field_opened", "finished_here", "field_closed")).toBe("asked");
  });

  it("folds behind a sheet, which covers the page", () => {
    expect(after("finished_here", "sheet_opened")).toBe("folded");
  });

  it("goes with « Annuler », and doesn't come back when the book is finished elsewhere", () => {
    expect(after("finished_here", "unfinished")).toBe("folded");
    expect(after("finished_here", "field_opened", "unfinished", "field_closed")).toBe("folded");
  });

  it("asks again when « Lu » is touched again", () => {
    expect(after("finished_here", "field_opened", "finished_here")).toBe("asked");
    expect(after("finished_here", "unfinished", "finished_here")).toBe("asked");
  });
});
