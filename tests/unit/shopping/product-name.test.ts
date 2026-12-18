import { describe, expect, it } from "vitest";
import { productNameKey, productNameTokens } from "@/domain/shopping/product-name";

describe("productNameKey (025 « the same product »)", () => {
  it.each([
    ["Pommes", "pomme"],
    ["pomme", "pomme"],
    ["POMMES", "pomme"],
    ["Œufs", "oeuf"],
    ["œuf", "oeuf"],
    ["OEUFS", "oeuf"],
    ["Bœuf haché", "boeuf hache"],
    ["Salade cæsar", "salade caesar"],
    ["Pâtes", "pate"],
    ["Crème fraîche", "creme fraiche"],
    ["  Pommes   de\u00a0 terre ", "pomme de terre"],
    ["Choux", "chou"],
    ["Chou-fleur", "chou fleur"],
    ["choux-fleurs", "chou fleur"],
    ["Ail_des_ours", "ail de our"],
    ["Jus", "ju"],
    ["Express", "expres"],
    ["Lait d’avoine", "lait d'avoine"],
    ["Lait d‘avoine", "lait d'avoine"],
    ["Lait d'avoines", "lait d'avoine"],
    ["a b", "a b"],
    ["", ""],
  ])("« %s » → « %s »", (name, key) => {
    expect(productNameKey(name)).toBe(key);
  });

  it("drops one trailing « s » or « x » per word, never more", () => {
    expect(productNameKey("Bisous")).toBe("bisou");
    expect(productNameKey("Prixs")).toBe("prix");
    expect(productNameKey("s")).toBe("s");
  });

  it("makes « Pommes » and « pomme » one product, « lait » and « lait d'avoine » two", () => {
    expect(productNameKey("Pommes")).toBe(productNameKey("pomme"));
    expect(productNameKey("Œufs")).toBe(productNameKey("oeuf"));
    expect(productNameKey("Lait")).toBe(productNameKey("laits"));
    expect(productNameKey("lait")).not.toBe(productNameKey("lait d'avoine"));
    expect(productNameKey("Pâte")).toBe(productNameKey("pâté"));
  });
});

describe("productNameTokens", () => {
  it.each<[string, string[]]>([
    ["Lait d'avoine", ["lait", "d", "avoine"]],
    ["Lait d’avoines", ["lait", "d", "avoine"]],
    ["Pommes de terre", ["pomme", "de", "terre"]],
    ["L'huile d'olive", ["l", "huile", "d", "olive"]],
    ["Chou-fleur", ["chou", "fleur"]],
    ["Œufs", ["oeuf"]],
    ["  ", []],
    ["''", []],
  ])("« %s » → %o", (name, tokens) => {
    expect(productNameTokens(name)).toEqual(tokens);
  });
});
