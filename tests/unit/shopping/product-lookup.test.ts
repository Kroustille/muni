import { describe, expect, it } from "vitest";
import { GROCERY_PRODUCTS } from "@/domain/shopping/grocery-catalog";
import { findProduct, unitChoice } from "@/domain/shopping/product-lookup";
import { productNameTokens } from "@/domain/shopping/product-name";
import { ALL_UNITS_ORDER, type QuantityUnit } from "@/domain/units";

const withoutAccents = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "");

describe("the grocery catalog (025 FR-007)", () => {
  it("ships about 200 products with stable kebab-case ids", () => {
    expect(GROCERY_PRODUCTS.length).toBeGreaterThanOrEqual(200);
    for (const product of GROCERY_PRODUCTS) {
      expect(product.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(product.forms.length).toBeGreaterThan(0);
    }
    const ids = GROCERY_PRODUCTS.map((product) => product.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives a lot to the eggs only (decision 19)", () => {
    const withLot = GROCERY_PRODUCTS.filter((product) => product.lot !== undefined);
    expect(withLot.map((product) => [product.id, product.lot])).toEqual([["oeuf", 6]]);
  });

  it("never lets two ids share a form key", () => {
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const product of GROCERY_PRODUCTS) {
      for (const form of product.forms) {
        const key = productNameTokens(form).join(" ");
        const previous = owner.get(key);
        if (previous !== undefined && previous !== product.id) {
          clashes.push(`« ${form} »: ${previous} and ${product.id}`);
        }
        owner.set(key, product.id);
      }
    }
    expect(clashes).toEqual([]);
  });
});

describe("findProduct (SC-004)", () => {
  it.each(GROCERY_PRODUCTS.map((product) => [product.id, product] as const))(
    "finds « %s » singular, plural, in upper case and without accents",
    (id, product) => {
      const singular = product.forms[0];
      const plural = product.forms[1] ?? singular;
      for (const form of [singular, plural]) {
        expect(findProduct(form)?.id, form).toBe(id);
        expect(findProduct(form.toUpperCase())?.id, form.toUpperCase()).toBe(id);
        expect(findProduct(withoutAccents(form))?.id, withoutAccents(form)).toBe(id);
        expect(findProduct(` ${form[0].toUpperCase()}${form.slice(1)} `)?.id).toBe(id);
      }
    },
  );

  it("finds every listed form, variants included", () => {
    const misses = GROCERY_PRODUCTS.flatMap((product) =>
      product.forms
        .filter((form) => findProduct(form)?.id !== product.id)
        .map((form) => `${product.id}: « ${form} » → ${findProduct(form)?.id ?? "null"}`),
    );
    expect(misses).toEqual([]);
  });

  it.each([
    ["Œufs", "oeuf"],
    ["oeuf", "oeuf"],
    ["OEUFS", "oeuf"],
    ["œufs de caille", "oeuf"],
    ["pdt", "pomme-de-terre"],
    ["Sopalin", "essuie-tout"],
    ["Nutella", "pate-a-tartiner"],
    ["Coca-Cola", "coca"],
    ["coca cola", "coca"],
    ["choux-fleurs", "chou-fleur"],
    ["Choux de Bruxelles", "chou-de-bruxelles"],
    ["Pastis 51", "pastis"],
  ])("« %s » is « %s »", (name, id) => {
    expect(findProduct(name)?.id).toBe(id);
  });

  it.each([
    ["pomme de terre", "pomme-de-terre"],
    ["Pommes de terre", "pomme-de-terre"],
    ["pommes", "pomme"],
    ["patate douce", "patate-douce"],
    ["patates", "pomme-de-terre"],
    ["noix de coco", "noix-de-coco"],
    ["noix de Saint-Jacques", "noix-de-saint-jacques"],
    ["noix", "noix"],
    ["chou de Bruxelles", "chou-de-bruxelles"],
    ["chou rouge", "chou"],
    ["blanc de poulet", "blanc-de-poulet"],
    ["cuisse de poulet", "cuisse-de-poulet"],
    ["poulet rôti", "poulet"],
    ["poisson pané", "poisson-pane"],
    ["concentré de tomate", "concentre-de-tomate"],
  ])("at the same start, the longest form wins: « %s » → %s", (name, id) => {
    expect(findProduct(name)?.id).toBe(id);
  });

  it.each([
    ["lait demi-écrémé", "lait"],
    ["Laits", "lait"],
    ["lait d'avoine", "lait"],
    ["Lait d’avoine", "lait"],
    ["lait de coco", "lait"],
    ["huile d'olive", "huile"],
    ["eau de javel", "eau"],
    ["tomates cerises", "tomate"],
    ["fruits de mer", "fruit"],
    ["blanc de dinde", "dinde"],
    ["côte de bœuf", "boeuf"],
    ["tête d'ail", "ail"],
    ["capsules de café", "capsule"],
    ["tablette de chocolat", "chocolat"],
    ["bio pommes", "pomme"],
  ])("the first known word counts: « %s » → %s", (name, id) => {
    expect(findProduct(name)?.id).toBe(id);
  });

  it.each([
    ["tarte aux pommes", "tarte", "piece"],
    ["sauce tomate", "sauce", "piece"],
    ["sauce soja", "sauce-soja", "liquid"],
    ["jus de pomme", "jus", "liquid"],
    ["jus d'orange", "jus", "liquid"],
    ["yaourt à la fraise", "yaourt", "piece"],
    ["crème dessert", "creme-dessert", "piece"],
    ["crème fraîche", "creme", "liquid"],
    ["crème de marrons", "creme-de-marrons", "piece"],
    ["thé glacé", "the-glace", "liquid"],
    ["thé vert", "the", "piece"],
    ["pâte feuilletée", "pate-feuilletee", "piece"],
    ["pâte à tartiner", "pate-a-tartiner", "piece"],
    ["pâtes", "pate", "weight"],
    ["pâtes complètes", "pate", "weight"],
    ["compote de pommes", "compote", "piece"],
    ["confiture de fraises", "confiture", "piece"],
    ["soupe de légumes", "soupe", "liquid"],
    ["coulis de tomate", "concentre-de-tomate", "piece"],
  ])("a compound head wins over a later ingredient: « %s » → %s (%s)", (name, id, family) => {
    const product = findProduct(name);
    expect(product?.id).toBe(id);
    expect(product?.family).toBe(family);
  });

  it("reads « pâté » alone as « pâtes », as the owner accepted (catalog.md)", () => {
    expect(findProduct("pâté")?.id).toBe("pate");
    expect(findProduct("pâté de campagne")?.id).toBe("pate-de-campagne");
  });

  it.each(["truc", "Kinder Bueno", "", "   ", "de la", "7up"])(
    "does not know « %s »",
    (name) => {
      expect(findProduct(name)).toBeNull();
    },
  );
});

describe("unitChoice (FR-008, FR-010, FR-011)", () => {
  const choice = (name: string, remembered: QuantityUnit | null, current: QuantityUnit | null) =>
    unitChoice({ name, remembered, current });

  it("puts the family's units forward and keeps the rest behind « Autre unité »", () => {
    expect(choice("pommes", null, null)).toEqual({
      putForward: ["kg", "g"],
      others: ["piece", "ml", "cl", "l"],
      lot: null,
    });
    expect(choice("lait", null, null)).toEqual({
      putForward: ["l", "cl", "ml"],
      others: ["piece", "g", "kg"],
      lot: null,
    });
    expect(choice("avocats", null, null)).toEqual({
      putForward: ["piece"],
      others: ["g", "kg", "ml", "cl", "l"],
      lot: null,
    });
  });

  it("puts the remembered unit first, before the family", () => {
    expect(choice("pommes", "g", null)).toEqual({
      putForward: ["g", "kg"],
      others: ["piece", "ml", "cl", "l"],
      lot: null,
    });
    expect(choice("bananes", "piece", null)).toEqual({
      putForward: ["piece", "kg", "g"],
      others: ["ml", "cl", "l"],
      lot: null,
    });
  });

  it("shows every unit for an unknown product, number alone first", () => {
    expect(choice("truc", null, null)).toEqual({
      putForward: [...ALL_UNITS_ORDER],
      others: [],
      lot: null,
    });
    expect(choice("truc", "cl", null)).toEqual({
      putForward: ["cl", "piece", "g", "kg", "ml", "l"],
      others: [],
      lot: null,
    });
  });

  it("always shows the current unit", () => {
    expect(choice("pommes", null, "l")).toEqual({
      putForward: ["kg", "g", "l"],
      others: ["piece", "ml", "cl"],
      lot: null,
    });
    expect(choice("pommes", "g", "g").putForward).toEqual(["g", "kg"]);
    expect(choice("pommes", "piece", "cl")).toEqual({
      putForward: ["piece", "kg", "g", "cl"],
      others: ["ml", "l"],
      lot: null,
    });
  });

  it("gives the lot of 6 to « œufs » only", () => {
    expect(choice("Œufs", null, null)).toEqual({
      putForward: ["piece"],
      others: ["g", "kg", "ml", "cl", "l"],
      lot: 6,
    });
    expect(choice("oeufs de caille", null, "piece").lot).toBe(6);
    expect(choice("yaourts", null, null).lot).toBeNull();
    expect(choice("truc", null, null).lot).toBeNull();
  });

  it("never loses a unit: put forward and others together are every unit, once", () => {
    const names = ["pommes", "lait", "œufs", "truc", "sauce tomate"];
    const options: (QuantityUnit | null)[] = [null, ...ALL_UNITS_ORDER];
    for (const name of names) {
      for (const remembered of options) {
        for (const current of options) {
          const { putForward, others } = choice(name, remembered, current);
          expect([...putForward, ...others].sort()).toEqual([...ALL_UNITS_ORDER].sort());
          if (remembered) expect(putForward[0]).toBe(remembered);
          if (current) expect(putForward).toContain(current);
        }
      }
    }
  });
});
