import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { DirectText, type DirectTextProps } from "@/components/direct-edit/direct-text";
import { FieldButton } from "@/components/direct-edit/field-button";

const scope = vi.hoisted(() => ({ openField: null as string | null }));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({ keep() {}, flush() {}, forget() {} }),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  useDirectEdit: () => ({
    owner: { kind: "souvenir", id: "s1" },
    openField: scope.openField,
    open() {},
    shut() {},
  }),
  useFieldTools: () => ({ resumed: undefined, applyEdit: async () => null, tell() {} }),
}));

/** 028 T2819: what a text edited in place looks like, read and edited. */

const TITLE: DirectTextProps = {
  field: "title",
  name: "le titre",
  as: "h1",
  value: "Dîner chez Lea",
  rules: TEXT_RULES.souvenir.title,
  className: "text-2xl",
  edit: () => ({ owner: { kind: "souvenir", id: "s1" }, change: () => ({}) }),
  messages: { changed: "Titre modifié", tooLong: "Trop long" },
};
const BODY: DirectTextProps = {
  ...TITLE,
  field: "body",
  name: "le récit",
  as: "p",
  value: "Un soir\n",
  rules: TEXT_RULES.souvenir.body,
};

const render = (props: DirectTextProps) =>
  renderToStaticMarkup(createElement(DirectText, props) as ReactElement);
const tags = (html: string, tag: string) =>
  html.match(new RegExp(`<${tag}(?=[\\s>])[^>]*>`, "gu")) ?? [];

describe("DirectText, read", () => {
  beforeEach(() => {
    scope.openField = null;
  });

  it("stays a heading, with the text as it is stored", () => {
    const html = render(TITLE);
    expect(html).toMatch(/<h1[^>]*>Dîner chez Lea<\/h1>/u);
    expect(html).not.toContain("<textarea");
  });

  it("has one button, named with the field, beside the text", () => {
    const html = render(TITLE);
    expect(tags(html, "button")).toHaveLength(1);
    expect(html).toMatch(/<\/h1>.*<button[^>]*>Modifier le titre<\/button>/u);
  });

  it("tells its field and its pattern", () => {
    expect(render(TITLE)).toContain('data-field="title" data-pattern="line"');
    expect(render(BODY)).toContain('data-field="body" data-pattern="text"');
    expect(render(TITLE)).not.toContain("data-open");
  });

  it("shows nothing while it is empty: its « + » opens it", () => {
    expect(render({ ...BODY, value: null })).toBe("");
    expect(render({ ...BODY, value: "  " })).toBe("");
  });

  it("draws its frame around the words", () => {
    const html = render({ ...BODY, frame: (text) => createElement("blockquote", {}, text) });
    expect(html).toMatch(/<blockquote><div[^>]*><p[^>]*>Un soir\n<\/p><\/div><\/blockquote>/u);
  });
});

describe("DirectText, edited", () => {
  it("covers the read text with a field of the same style", () => {
    scope.openField = "title";
    const html = render(TITLE);
    const [field] = tags(html, "textarea");
    expect(html).toContain("data-open");
    expect(html).toMatch(/<h1[^>]*class="text-2xl direct-edit-text"/u);
    expect(field).toContain('class="text-2xl direct-edit-text');
    expect(field).toContain('data-like="h1"');
    expect(field).toContain('aria-label="Titre"');
    expect(field).toContain('enterKeyHint="done"');
    expect(html).toContain(">Dîner chez Lea</textarea>");
  });

  it("never cuts what is typed", () => {
    scope.openField = "title";
    expect(render(TITLE).toLowerCase()).not.toContain("maxlength");
  });

  it("gives a long text its last empty line, and « OK »", () => {
    scope.openField = "body";
    const html = render(BODY);
    expect(html).toContain("Un soir\n\u200b</p>");
    expect(html).toMatch(/data-testid="edit-ok"[^>]*>OK<\/button>/u);
    scope.openField = "title";
    expect(render(TITLE)).not.toContain("edit-ok");
  });

  it("opens empty from « + »", () => {
    scope.openField = "body";
    const html = render({ ...BODY, value: null, placeholder: "Quelques mots" });
    expect(html).toContain('placeholder="Quelques mots"');
  });
});

describe("FieldButton", () => {
  it("adds the value of what isn't a text", () => {
    const html = renderToStaticMarkup(
      createElement(FieldButton, { name: "l'humeur", value: "Joyeux", onOpen() {} }),
    );
    expect(html).toContain("Modifier l&#x27;humeur : Joyeux");
  });
});
