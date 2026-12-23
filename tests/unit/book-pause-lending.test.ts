import { describe, expect, it } from "vitest";

import {
  loanReturnPatch,
  normalizePagesReadForStatus,
  pagesReadApplicable,
  parsePagesReadInput,
} from "@/application/books/book-pause-lending";

describe("book pause and lending rules (FR-B03, FR-B04)", () => {
  it("shows pages read only for reading and paused", () => {
    expect(pagesReadApplicable("reading")).toBe(true);
    expect(pagesReadApplicable("paused")).toBe(true);
    expect(pagesReadApplicable("to_read")).toBe(false);
    expect(pagesReadApplicable("read")).toBe(false);
  });

  it("clears pages read when status leaves reading/paused", () => {
    expect(normalizePagesReadForStatus("read", 40)).toBeNull();
    expect(normalizePagesReadForStatus("reading", 40)).toBe(40);
    expect(normalizePagesReadForStatus("paused", 10)).toBe(10);
  });

  it("parses pages read input", () => {
    expect(parsePagesReadInput("")).toBeNull();
    expect(parsePagesReadInput("42")).toBe(42);
    expect(parsePagesReadInput("3.5")).toBeNull();
    expect(parsePagesReadInput("-1")).toBeNull();
  });

  it("clears loan on return", () => {
    expect(loanReturnPatch()).toEqual({ loanedTo: null, loanedToPersonId: null, loanedAt: null });
  });
});
