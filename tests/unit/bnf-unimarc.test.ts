import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  dataFields,
  firstSubfield,
  readSruUnimarcRecords,
  SruResponseError,
  subfieldValues,
} from "@/adapters/bnf/unimarc";

const FIXTURES = join(process.cwd(), "tests/fixtures/bnf");

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

describe("readSruUnimarcRecords", () => {
  it("reads the leader, control fields and data fields of a BnF unimarcXchange record", () => {
    const [record, ...rest] = readSruUnimarcRecords(fixture("sru-9782072895098-anomalie.xml"));

    expect(rest).toEqual([]);
    expect(record!.leader).toBe("     cam  22        450 ");
    expect(record!.controlFields["001"]).toBe("FRBNF465884380000003");

    const [title] = dataFields(record!, "200");
    expect(title).toMatchObject({ tag: "200", ind1: "1", ind2: " " });
    expect(title!.subfields).toEqual([
      { code: "a", value: "L'anomalie" },
      { code: "b", value: "Texte imprimé" },
      { code: "e", value: "roman" },
      { code: "f", value: "Hervé Le Tellier" },
    ]);
    expect(dataFields(record!, "214").map((field) => field.ind2)).toEqual(["0", "3"]);
  });

  it("strips MARC non-sorting markers and trims values", () => {
    const [record] = readSruUnimarcRecords(fixture("sru-9782368120354-maia.xml"));
    const [series] = dataFields(record!, "461");
    expect(subfieldValues(series!, "t")).toEqual(["Les sept soeurs", "Lucinda Riley"]);
    expect(firstSubfield(series!, "v")).toBe("1");
    expect(firstSubfield(series!, "z")).toBeUndefined();
  });

  it("returns every record of a multi-record response, in order", () => {
    const xml = `<?xml version="1.0"?>
<srw:searchRetrieveResponse xmlns:srw="http://www.loc.gov/zing/srw/">
<srw:numberOfRecords>2</srw:numberOfRecords>
<srw:records>
${[1, 2]
  .map(
    (n) => `<srw:record><srw:recordData>
<mxc:record xmlns:mxc="info:lc/xmlns/marcxchange-v2" format="UNIMARC" type="Bibliographic">
<mxc:leader>     nam  22        450 </mxc:leader>
<mxc:datafield tag="200" ind1="1" ind2=" "><mxc:subfield code="a">Titre ${n}</mxc:subfield></mxc:datafield>
</mxc:record></srw:recordData></srw:record>`,
  )
  .join("\n")}
</srw:records>
</srw:searchRetrieveResponse>`;

    const records = readSruUnimarcRecords(xml);
    expect(records.map((record) => firstSubfield(dataFields(record, "200")[0]!, "a"))).toEqual([
      "Titre 1",
      "Titre 2",
    ]);
  });

  it("returns no records when BnF found nothing", () => {
    expect(readSruUnimarcRecords(fixture("sru-9782205049657-no-records.xml"))).toEqual([]);
  });

  it("throws SruResponseError when the response carries SRU diagnostics", () => {
    expect(() => readSruUnimarcRecords(fixture("sru-diagnostic-unknown-schema.xml"))).toThrow(
      new SruResponseError("BnF SRU diagnostic: Schéma inconnu pour la récupération (unimarc)"),
    );
  });

  it("throws SruResponseError on something that is not an SRU response", () => {
    expect(() => readSruUnimarcRecords("<html><body>Maintenance</body></html>")).toThrow(
      SruResponseError,
    );
    expect(() => readSruUnimarcRecords("<html><body>")).toThrow(SruResponseError);
  });
});
