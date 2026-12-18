import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

/**
 * SC-006: real-life pre-025 free-text quantities and what 025 must read from them (FR-028, US5-1).
 * Each one is converted with the same meaning, or kept verbatim as the précision: 0 lost.
 */
export type LegacyCorpusEntry = { text: string | null; expected: ShoppingQuantity };

const as = (
  text: string | null,
  hundredths: number,
  unit: QuantityUnit = "piece",
  note: string | null = null,
): LegacyCorpusEntry => ({ text, expected: { hundredths, unit, note } });

/** Kept verbatim (trimmed) as the précision, at the default. */
const verbatim = (text: string): LegacyCorpusEntry => as(text, 100, "piece", text.trim());

const LONG_NOTE =
  "le grand pot de crème fraîche épaisse de la ferme, celui avec le couvercle vert, pas l'allégé ni le liquide, merci bien.";

export const LEGACY_LONG_TEXT = LONG_NOTE;

export const LEGACY_CORPUS: readonly LegacyCorpusEntry[] = [
  // Empty: the default.
  as(null, 100),
  as("", 100),
  as("   ", 100),

  // The whole text is understood.
  as("2", 200),
  as("1", 100),
  as("12", 1_200),
  as("1kg", 100, "kg"),
  as("1 kg", 100, "kg"),
  as("1KG", 100, "kg"),
  as("500 g", 50_000, "g"),
  as("500g", 50_000, "g"),
  as("500 gr", 50_000, "g"),
  as("1,5 L", 150, "l"),
  as("1.5l", 150, "l"),
  as("75cl", 7_500, "cl"),
  as("75 CL", 7_500, "cl"),
  as("250 ml", 25_000, "ml"),
  as("2 litres", 200, "l"),
  as("1 kilo", 100, "kg"),
  as("2\u00a0kg", 200, "kg"),
  as("  2 kg  ", 200, "kg"),
  as("x3", 300),
  as("X3", 300),
  as("3x", 300),
  as("× 2", 200),
  as("2 kg ·", 200, "kg"),

  // Only the start is understood: the rest becomes the précision.
  as("2 paquets", 200, "piece", "paquets"),
  as("1 paquet", 100, "piece", "paquet"),
  as("3 boîtes de 6", 300, "piece", "boîtes de 6"),
  as("2 kg bio", 200, "kg", "bio"),
  as("1 · bio", 100, "piece", "bio"),
  as("2·bio", 200, "piece", "bio"),
  as("2 kg · le moins cher", 200, "kg", "le moins cher"),
  as("1,5 L · 2 bouteilles", 150, "l", "2 bouteilles"),
  as("2 kgbio", 200, "piece", "kgbio"),
  as(`2 ${LONG_NOTE}`, 200, "piece", LONG_NOTE),

  // Not understood: kept whole.
  verbatim("un peu"),
  verbatim("le gros"),
  verbatim("Le gros"),
  verbatim("beaucoup de tomates"),
  verbatim("pour la raclette"),
  verbatim("1/2"),
  verbatim("1/2 litre"),
  verbatim("2 1/2"),
  verbatim("0"),
  verbatim("0 g"),
  verbatim("2 %"),
  verbatim("12000 g"),
  verbatim("1 000 g"),
  verbatim("3,555 kg"),
  verbatim("x3 bio"),
  verbatim("x0"),
  verbatim(" quelques-unes "),
  verbatim(LONG_NOTE),
];
