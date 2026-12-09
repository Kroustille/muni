/** Scales a catalog review score may be written in ("4/5", "75/100"). */
const SUPPORTED_SCALES = new Set([5, 10, 100]);

const FRACTION_PATTERN = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+)$/;
const NUMBER_PATTERN = /^\d+(?:\.\d+)?$/;

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Catalog rating on the 0–10 scale stored on movies (FR-007), from a review score
 * such as "8.0/10", "4/5", "75/100" or a bare "8.3". Percentages ("91%") are
 * rejected: they count positive reviews, they do not rate the title.
 */
export function parseReviewScoreOutOfTen(raw: string): number | undefined {
  const text = raw.trim();
  const fraction = FRACTION_PATTERN.exec(text);
  if (fraction) {
    const score = Number(fraction[1]);
    const scale = Number(fraction[2]);
    if (!SUPPORTED_SCALES.has(scale) || score > scale) return undefined;
    return roundToTenth((score / scale) * 10);
  }
  if (NUMBER_PATTERN.test(text)) {
    const score = Number(text);
    return score <= 10 ? roundToTenth(score) : undefined;
  }
  return undefined;
}
