import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GROCERY_PRODUCTS } from "@/domain/shopping/grocery-catalog";
import { parseCatalog, renderCatalog } from "../../../scripts/dev/grocery-catalog.mjs";

/** The reviewed `catalog.md` is the source; the TS module is generated from it (plan § Catalog). */
const CATALOG_MD = join(process.cwd(), "specs/025-quantites-courses/catalog.md");
const CATALOG_TS = join(process.cwd(), "src/domain/shopping/grocery-catalog.ts");

describe("grocery catalog: the document and the TS agree", () => {
  const products = parseCatalog(readFileSync(CATALOG_MD, "utf8"));

  it("reads every product row of catalog.md", () => {
    expect(products.length).toBe(242);
    expect(products.filter((product) => product.family === "liquid")).toHaveLength(15);
    expect(products.filter((product) => product.family === "weight")).toHaveLength(93);
    expect(products.filter((product) => product.family === "piece")).toHaveLength(134);
  });

  it("ships exactly the products, forms, families and lots of catalog.md", () => {
    expect(GROCERY_PRODUCTS).toEqual(products);
  });

  it("is the generator's output for catalog.md (run `node scripts/dev/grocery-catalog.mjs`)", async () => {
    expect(readFileSync(CATALOG_TS, "utf8")).toBe(await renderCatalog(products));
  });

  it("refuses a row with an unknown family or a bad lot", () => {
    const row = (family: string, lot: string) =>
      `| x | X | x, xs | ${family} | ${lot} | note |\n`;
    expect(() => parseCatalog(row("légume", ""))).toThrow(/family/);
    expect(() => parseCatalog(row("poids", "six"))).toThrow(/lot/);
    expect(() => parseCatalog(row("poids", "0"))).toThrow(/lot/);
  });

  it("skips headers, separators and the families table", () => {
    const md = [
      "| Famille | Unités proposées |",
      "|---|---|",
      "| `liquide` | L · cl · ml |",
      "| id | nom affiché | formes | famille | lot | note |",
      "|---|---|---|---|---|---|",
      "| oeuf | Œuf | œuf, œufs | pièce | 6 | Boîtes de 6. |",
      "| jus | Jus | jus | liquide | | |",
    ].join("\n");
    expect(parseCatalog(md)).toEqual([
      { id: "oeuf", forms: ["œuf", "œufs"], family: "piece", lot: 6 },
      { id: "jus", forms: ["jus"], family: "liquid" },
    ]);
  });
});
