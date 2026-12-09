import { describe, expect, it } from "vitest";

import {
  childElements,
  firstChildElement,
  localName,
  parseXml,
  textContent,
  XmlParseError,
} from "@/adapters/bnf/xml";

describe("parseXml", () => {
  it("parses nested elements, attributes and text, skipping the XML declaration", () => {
    const root = parseXml(
      `<?xml version="1.0" encoding="UTF-8"?>\n<a:root xmlns:a="urn:a" id='r1'><a:item code="x">one</a:item><a:item code="y">two</a:item></a:root>`,
    );

    expect(root.name).toBe("a:root");
    expect(root.attributes).toEqual({ "xmlns:a": "urn:a", id: "r1" });
    const items = childElements(root, "item");
    expect(items.map((item) => item.attributes.code)).toEqual(["x", "y"]);
    expect(items.map(textContent)).toEqual(["one", "two"]);
  });

  it("decodes predefined entities and numeric character references", () => {
    const root = parseXml(
      `<r a="&quot;q&quot; &amp; &lt;b&gt;">Brodard &amp; Taupin &#233;t&#xE9; &apos;ok&apos; &#136;Les &#137;sept</r>`,
    );

    expect(root.attributes.a).toBe('"q" & <b>');
    expect(textContent(root)).toBe("Brodard & Taupin été 'ok' \u0088Les \u0089sept");
  });

  it("leaves unknown entities and out-of-range character references as written", () => {
    expect(textContent(parseXml("<r>&nbsp;&constructor;&#99999999;</r>"))).toBe(
      "&nbsp;&constructor;&#99999999;",
    );
  });

  it("handles self-closing elements, comments and CDATA sections", () => {
    const root = parseXml(`<r><!-- note --><empty/><c><![CDATA[a < b & c]]></c></r>`);

    expect(firstChildElement(root, "empty")?.children).toEqual([]);
    expect(textContent(firstChildElement(root, "c")!)).toBe("a < b & c");
  });

  it("keeps a '>' that appears inside a quoted attribute value", () => {
    const root = parseXml(`<r note="a > b"><x/></r>`);
    expect(root.attributes.note).toBe("a > b");
    expect(childElements(root, "x")).toHaveLength(1);
  });

  it("matches children by local name, whatever the namespace prefix", () => {
    const root = parseXml(`<srw:r xmlns:srw="urn:s"><srw:records/><records/></srw:r>`);
    expect(localName("srw:records")).toBe("records");
    expect(localName("records")).toBe("records");
    expect(childElements(root, "records")).toHaveLength(2);
    expect(firstChildElement(root, "missing")).toBeUndefined();
  });

  it.each([
    ["mismatched end tag", "<a><b></a></b>"],
    ["unclosed element", "<a><b></b>"],
    ["unterminated tag", "<a><b"],
    ["stray end tag", "</a>"],
    ["no root element", "  just text  "],
    ["two root elements", "<a/><b/>"],
    ["unterminated comment", "<a><!-- never closed</a>"],
  ])("throws XmlParseError on %s", (_label, source) => {
    expect(() => parseXml(source)).toThrow(XmlParseError);
  });
});
