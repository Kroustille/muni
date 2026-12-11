import { describe, expect, it } from "vitest";

import {
  IDEA_TITLE_MAX_LENGTH,
  ideaDisplayTitle,
  ideaTextIssue,
  ideaTitleFromText,
  normalizeIdeaText,
} from "@/domain/ideas/idea-text";

import { buildIdea, TEXT_FIXTURES } from "./fixtures";

const codePoints = (value: string): number => Array.from(value).length;

describe("idea text rules (021 FR-011 to FR-013, SC-004)", () => {
  it("has at least 20 fixtures", () => {
    expect(TEXT_FIXTURES.length).toBeGreaterThanOrEqual(20);
  });

  it.each(TEXT_FIXTURES)("$name", ({ raw, notes, issue, title }) => {
    expect(ideaTextIssue(raw)).toBe(issue);
    if (notes === null) return;
    expect(normalizeIdeaText(raw)).toBe(notes);
    expect(ideaTitleFromText(notes)).toBe(title);
    expect(ideaTitleFromText(raw)).toBe(title);
    expect(codePoints(ideaTitleFromText(notes))).toBeLessThanOrEqual(IDEA_TITLE_MAX_LENGTH);
  });

  it("caps the title at 120 code points", () => {
    expect(IDEA_TITLE_MAX_LENGTH).toBe(120);
  });

  it("cuts a long line at the last space within the first 119 code points", () => {
    const line = `${"Essayer la randonnée du lac ".repeat(5)}en partant tôt`;
    const title = ideaTitleFromText(line);
    // Code points 113–119 hold « Essayer »; the last space within the first 119 comes before it.
    expect(title).toBe(
      "Essayer la randonnée du lac Essayer la randonnée du lac Essayer la randonnée du lac Essayer la randonnée du lac…",
    );
    expect(title.endsWith(" …")).toBe(false);
  });

  it("collapses whitespace runs of the first line", () => {
    expect(ideaTitleFromText("  Un \t  deux   trois  \nquatre")).toBe("Un deux trois");
  });

  it("never leaves a lone surrogate in the title", () => {
    const title = ideaTitleFromText(`${"a".repeat(118)}😀😀😀`);
    expect(title).toBe(`${"a".repeat(118)}😀…`);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u.test(title)).toBe(false);
  });

  it("returns the empty title for a blank text", () => {
    expect(ideaTitleFromText(" \n ")).toBe("");
  });

  it("stores CRLF as LF (pasted text)", () => {
    expect(normalizeIdeaText("a\r\nb\r\n")).toBe("a\nb");
  });
});

describe("ideaDisplayTitle (FR-015)", () => {
  it("derives the title from the text when the text is present", () => {
    const idea = { ...buildIdea({ notes: "Nouvelle ligne\nsuite" }), title: "Ancien titre" };
    expect(ideaDisplayTitle(idea)).toBe("Nouvelle ligne");
  });

  it("falls back to the stored title when the text is blank or missing", () => {
    const idea = buildIdea({ notes: "Texte" });
    expect(ideaDisplayTitle({ ...idea, notes: null, title: "Titre seul" })).toBe("Titre seul");
    expect(ideaDisplayTitle({ ...idea, notes: "   ", title: "Titre seul" })).toBe("Titre seul");
  });

  it("returns the title of any other item type unchanged", () => {
    const idea = buildIdea({ notes: "Texte" });
    expect(ideaDisplayTitle({ ...idea, type: "book", notes: "Un avis", title: "Le livre" })).toBe(
      "Le livre",
    );
  });
});
