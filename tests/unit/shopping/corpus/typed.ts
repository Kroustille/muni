import type { QuantityUnit } from "@/domain/units";

/**
 * SC-003: typed quick-add texts and what 025 must read from them (FR-013, FR-014). `read` is false
 * when no quantity was read: the whole text (trimmed, spaces collapsed) is then the name, at the
 * default (1, number alone).
 */
export type TypedCorpusEntry = {
  text: string;
  name: string;
  hundredths: number;
  unit: QuantityUnit;
  read: boolean;
};

const read = (text: string, name: string, hundredths: number, unit: QuantityUnit = "piece") => ({
  text,
  name,
  hundredths,
  unit,
  read: true,
});

const kept = (text: string, name = text) => ({
  text,
  name,
  hundredths: 100,
  unit: "piece" as const,
  read: false,
});

export const TYPED_CORPUS: readonly TypedCorpusEntry[] = [
  // Form 1: a leading multiplier.
  read("x2 lait", "lait", 200),
  read("X2 lait", "lait", 200),
  read("×2 lait", "lait", 200),
  read("x 3 yaourts", "yaourts", 300),
  read("2x lait", "lait", 200),
  read("2 x lait", "lait", 200),
  read("3× bières", "bières", 300),
  read("2X Coca", "Coca", 200),

  // Form 2: a leading number and unit, « de » / « d' » dropped.
  read("2 kg pommes", "pommes", 200, "kg"),
  read("2kg pommes", "pommes", 200, "kg"),
  read("500 g de farine", "farine", 50_000, "g"),
  read("500g farine", "farine", 50_000, "g"),
  read("1,5 L lait", "lait", 150, "l"),
  read("1.5 l lait", "lait", 150, "l"),
  read("1,5L lait", "lait", 150, "l"),
  read("250 gr beurre", "beurre", 25_000, "g"),
  read("200 grammes de gruyère", "gruyère", 20_000, "g"),
  read("1 gramme de safran", "safran", 100, "g"),
  read("2 kilos de pommes de terre", "pommes de terre", 200, "kg"),
  read("1 kilo carottes", "carottes", 100, "kg"),
  read("1 kilogramme de sucre", "sucre", 100, "kg"),
  read("3 kilogrammes oranges", "oranges", 300, "kg"),
  read("500 ml crème", "crème", 50_000, "ml"),
  read("200 millilitres de lait de coco", "lait de coco", 20_000, "ml"),
  read("1 millilitre vanille", "vanille", 100, "ml"),
  read("75 cl vin rouge", "vin rouge", 7_500, "cl"),
  read("33cl bière", "bière", 3_300, "cl"),
  read("50 centilitres de rhum", "rhum", 5_000, "cl"),
  read("1 centilitre sirop", "sirop", 100, "cl"),
  read("2 litres de lait", "lait", 200, "l"),
  read("1 litre jus d'orange", "jus d'orange", 100, "l"),
  read("100 g d'amandes", "amandes", 10_000, "g"),
  read("100 g d’amandes", "amandes", 10_000, "g"),
  read("2 KG POMMES", "POMMES", 200, "kg"),
  read("500 G De Farine", "Farine", 50_000, "g"),
  read("2\u00a0kg pommes", "pommes", 200, "kg"),
  read("1,5\u202fL lait", "lait", 150, "l"),
  read("  2   kg   pommes  ", "pommes", 200, "kg"),
  read("0,5 kg cerises", "cerises", 50, "kg"),
  read("1,25 kg poulet", "poulet", 125, "kg"),
  read("9999 g sel", "sel", 999_900, "g"),

  // Form 3: a leading number alone.
  read("6 œufs", "œufs", 600),
  read("12 Œufs", "Œufs", 1_200),
  read("3 avocats", "avocats", 300),
  read("1 Kinder Bueno", "Kinder Bueno", 100),
  read("2 l'eau", "l'eau", 200),
  read("2 gâteaux", "gâteaux", 200),
  read("2 gros oignons", "gros oignons", 200),
  read("2 xérès", "xérès", 200),
  read("1,5 baguette", "baguette", 150),

  // Form 4: a trailing number glued to or followed by a unit.
  read("pommes 2kg", "pommes", 200, "kg"),
  read("pommes 2 kg", "pommes", 200, "kg"),
  read("lait 1,5 L", "lait", 150, "l"),
  read("Coca 1,5L", "Coca", 150, "l"),
  read("farine 500 g", "farine", 50_000, "g"),
  read("vin 75 cl", "vin", 7_500, "cl"),
  read("Pastis 51 70 cl", "Pastis 51", 7_000, "cl"),
  read("crème 20 centilitres", "crème", 2_000, "cl"),
  read("sucre 1 kilo", "sucre", 100, "kg"),

  // Form 5: a trailing multiplier.
  read("lait x2", "lait", 200),
  read("lait ×2", "lait", 200),
  read("lait 2x", "lait", 200),
  read("lait x 2", "lait", 200),
  read("Pastis 51 x2", "Pastis 51", 200),

  // FR-014: these stay in the name.
  kept("Pastis 51"),
  kept("lait 2"),
  kept("7up"),
  kept("7Up citron"),
  kept("Yaourt 0 %"),
  kept("Yaourt 0%"),
  kept("0 % yaourt"),
  kept("Lait 2.5%"),
  kept("1/2"),
  kept("1/2 baguette"),
  kept("baguette 1/2"),
  kept("12000 g"),
  kept("12000 g farine"),
  kept("10000 pommes"),
  kept("0 pomme"),
  kept("1,555 kg sucre"),
  kept("1 000 g farine"),
  kept("1 000 g"),
  kept("2 x 500 g"),
  kept("4x4"),
  kept("Evian 6x1,5L"),
  kept("2 kg"),
  kept("6"),
  kept("x2"),
  kept("lait"),
  kept("  Pastis   51 ", "Pastis 51"),
  kept(""),
];
