/**
 * Minimal XML parser for the BnF SRU responses: elements, attributes, text, entity and
 * character references, comments, CDATA and the XML declaration. No DTDs, no namespace
 * resolution (names keep their prefix; match them with `localName`). Not a general-purpose
 * parser — it only needs to read well-formed SRU/MARCXchange documents and reject garbage.
 */

export type XmlElement = {
  /** Qualified name as written, e.g. `mxc:subfield`. */
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
};

export type XmlNode = XmlElement | string;

export class XmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XmlParseError";
  }
}

const PREDEFINED_ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);

const MAX_CODE_POINT = 0x10ffff;

/** Replace `&amp;`-style entities and `&#233;` / `&#xE9;` character references. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (reference, body: string) => {
    if (!body.startsWith("#")) return PREDEFINED_ENTITIES.get(body) ?? reference;
    const hex = body[1] === "x" || body[1] === "X";
    const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return codePoint <= MAX_CODE_POINT ? String.fromCodePoint(codePoint) : reference;
  });
}

const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Split the inside of a start tag (`name attr="v" …`) into its name and attributes. */
function readStartTag(inside: string): Pick<XmlElement, "name" | "attributes"> {
  const nameEnd = inside.search(/\s|$/);
  const name = inside.slice(0, nameEnd);
  if (name === "") throw new XmlParseError("Element without a name");
  const attributes: Record<string, string> = {};
  for (const match of inside.slice(nameEnd).matchAll(ATTRIBUTE)) {
    attributes[match[1]!] = decodeEntities(match[2] ?? match[3] ?? "");
  }
  return { name, attributes };
}

/** Index of the `>` closing the tag that starts at `from`, skipping quoted attribute values. */
function findTagEnd(source: string, from: number): number {
  let quote: string | null = null;
  for (let index = from; index < source.length; index++) {
    const char = source[index];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  throw new XmlParseError("Unterminated tag");
}

/** Parse a document and return its root element. Throws XmlParseError when malformed. */
export function parseXml(source: string): XmlElement {
  const document: XmlElement = { name: "#document", attributes: {}, children: [] };
  const open: XmlElement[] = [document];
  const current = () => open[open.length - 1]!;

  function skipPast(terminator: string, from: number): number {
    const end = source.indexOf(terminator, from);
    if (end === -1) throw new XmlParseError(`Missing "${terminator}"`);
    return end + terminator.length;
  }

  let position = 0;
  while (position < source.length) {
    const tagStart = source.indexOf("<", position);
    const textEnd = tagStart === -1 ? source.length : tagStart;
    if (textEnd > position)
      current().children.push(decodeEntities(source.slice(position, textEnd)));
    if (tagStart === -1) break;

    if (source.startsWith("<?", tagStart)) {
      position = skipPast("?>", tagStart);
    } else if (source.startsWith("<!--", tagStart)) {
      position = skipPast("-->", tagStart);
    } else if (source.startsWith("<![CDATA[", tagStart)) {
      const end = skipPast("]]>", tagStart);
      current().children.push(source.slice(tagStart + "<![CDATA[".length, end - "]]>".length));
      position = end;
    } else if (source.startsWith("<!", tagStart)) {
      position = skipPast(">", tagStart); // <!DOCTYPE …> without an internal subset
    } else {
      const tagEnd = findTagEnd(source, tagStart + 1);
      const inside = source.slice(tagStart + 1, tagEnd).trim();
      if (inside.startsWith("/")) {
        const name = inside.slice(1).trim();
        if (open.length === 1 || current().name !== name) {
          throw new XmlParseError(`Unexpected </${name}>`);
        }
        open.pop();
      } else {
        const selfClosing = inside.endsWith("/");
        const element: XmlElement = {
          ...readStartTag(selfClosing ? inside.slice(0, -1).trim() : inside),
          children: [],
        };
        current().children.push(element);
        if (!selfClosing) open.push(element);
      }
      position = tagEnd + 1;
    }
  }

  if (open.length !== 1) throw new XmlParseError(`Unclosed <${current().name}>`);
  const roots = document.children.filter(isElement);
  if (roots.length !== 1) throw new XmlParseError("A document needs exactly one root element");
  return roots[0]!;
}

export function isElement(node: XmlNode): node is XmlElement {
  return typeof node !== "string";
}

/** `srw:records` → `records`. */
export function localName(name: string): string {
  return name.slice(name.indexOf(":") + 1);
}

/** Child elements with the given local name, in document order. */
export function childElements(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter(
    (child): child is XmlElement => isElement(child) && localName(child.name) === name,
  );
}

export function firstChildElement(element: XmlElement, name: string): XmlElement | undefined {
  return childElements(element, name)[0];
}

/** Concatenated text of an element and its descendants. */
export function textContent(element: XmlElement): string {
  return element.children.map((child) => (isElement(child) ? textContent(child) : child)).join("");
}
