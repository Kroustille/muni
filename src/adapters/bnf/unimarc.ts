import {
  childElements,
  firstChildElement,
  parseXml,
  textContent,
  XmlParseError,
  type XmlElement,
} from "./xml";

/**
 * Reader for BnF SRU `searchRetrieve` responses in the `unimarcXchange` schema:
 * `srw:records/srw:record/srw:recordData/mxc:record` (MARCXchange holding UNIMARC).
 */

export type UnimarcSubfield = { code: string; value: string };

export type UnimarcDataField = {
  tag: string;
  ind1: string;
  ind2: string;
  subfields: UnimarcSubfield[];
};

export type UnimarcRecord = {
  leader: string;
  controlFields: Record<string, string>;
  dataFields: UnimarcDataField[];
};

/** The response is not a usable SRU answer (diagnostic, HTML error page, broken XML…). */
export class SruResponseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "SruResponseError";
  }
}

/**
 * MARC non-sorting markers (NSB/NSE, e.g. `\u0088Les \u0089sept soeurs`) frame a leading
 * article that sorting skips; they are invisible control characters for display.
 */
const NON_SORTING_MARKERS = /[\u0088\u0089\u0098\u009c]/g;

function cleanValue(element: XmlElement): string {
  return textContent(element).replace(NON_SORTING_MARKERS, "").trim();
}

function readDataField(element: XmlElement): UnimarcDataField {
  return {
    tag: element.attributes.tag ?? "",
    ind1: element.attributes.ind1 ?? " ",
    ind2: element.attributes.ind2 ?? " ",
    subfields: childElements(element, "subfield").map((subfield) => ({
      code: subfield.attributes.code ?? "",
      value: cleanValue(subfield),
    })),
  };
}

function readRecord(element: XmlElement): UnimarcRecord {
  const leader = firstChildElement(element, "leader");
  return {
    leader: leader ? textContent(leader) : "",
    controlFields: Object.fromEntries(
      childElements(element, "controlfield").map((field) => [
        field.attributes.tag ?? "",
        cleanValue(field),
      ]),
    ),
    dataFields: childElements(element, "datafield").map(readDataField),
  };
}

function diagnosticMessage(root: XmlElement): string | null {
  const diagnostic = childElements(root, "diagnostics").flatMap((diagnostics) =>
    childElements(diagnostics, "diagnostic"),
  )[0];
  if (!diagnostic) return null;
  const message = firstChildElement(diagnostic, "message");
  const details = firstChildElement(diagnostic, "details");
  const text = message ? textContent(message).trim() : "unknown diagnostic";
  return details ? `${text} (${textContent(details).trim()})` : text;
}

/** The UNIMARC records of an SRU response, in result order. */
export function readSruUnimarcRecords(xml: string): UnimarcRecord[] {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (error) {
    if (error instanceof XmlParseError) {
      throw new SruResponseError(`BnF SRU response is not valid XML: ${error.message}`, {
        cause: error,
      });
    }
    throw error;
  }
  if (!root.name.endsWith("searchRetrieveResponse")) {
    throw new SruResponseError(`Unexpected BnF SRU response root <${root.name}>`);
  }
  const diagnostic = diagnosticMessage(root);
  if (diagnostic !== null) throw new SruResponseError(`BnF SRU diagnostic: ${diagnostic}`);

  return childElements(root, "records")
    .flatMap((records) => childElements(records, "record"))
    .flatMap((record) => childElements(record, "recordData"))
    .flatMap((data) => childElements(data, "record"))
    .map(readRecord);
}

/** Every occurrence of a data field, in record order. */
export function dataFields(record: UnimarcRecord, tag: string): UnimarcDataField[] {
  return record.dataFields.filter((field) => field.tag === tag);
}

/** Every non-empty value of a subfield code, in field order. */
export function subfieldValues(field: UnimarcDataField, code: string): string[] {
  return field.subfields
    .filter((subfield) => subfield.code === code && subfield.value !== "")
    .map((subfield) => subfield.value);
}

export function firstSubfield(field: UnimarcDataField, code: string): string | undefined {
  return subfieldValues(field, code)[0];
}
