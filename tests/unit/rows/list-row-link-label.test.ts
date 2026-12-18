import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListRow, type ListRowProps } from "@/components/rows/ListRow";

/** 025 FR-024: a row's link can say more than its visible title (« Pommes, quantité : 2 kg »). */

const render = (props: Partial<ListRowProps> = {}) =>
  renderToStaticMarkup(
    createElement(ListRow, {
      itemId: "00000000-0000-4000-8025-000000000001",
      title: "Pommes",
      leading: null,
      ...props,
    }),
  );

const linkTag = (html: string) => /<a [^>]*>/u.exec(html)?.[0] ?? "";

describe("ListRow linkLabel", () => {
  it("names the link after the title when absent, as before", () => {
    const html = render();
    expect(linkTag(html)).not.toContain("aria-label");
    expect(html).toMatch(/<a [^>]*>Pommes<\/a>/u);
  });

  it("names the link with the label and still shows the title", () => {
    const html = render({ linkLabel: "Pommes, quantité : 2 kilogrammes" });
    expect(linkTag(html)).toContain('aria-label="Pommes, quantité : 2 kilogrammes"');
    expect(html).toMatch(/<a [^>]*>Pommes<\/a>/u);
  });
});
