/** Class recipes for chips (016). Selection uses plume; aube stays reserved for actions. */

export function filterChipClasses(selected: boolean, className = ""): string {
  return [
    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors duration-150",
    selected
      ? "border-plume bg-plume-pale text-plume"
      : "border-trait bg-carte text-encre hover:border-sourdine",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Single-choice chip (quick-add type chips, a plant's place, a care type): the chosen one in
 * encre with a carte label, the others outlined; 44px tall.
 */
export function choiceChipClasses(selected: boolean, className = ""): string {
  return [
    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors duration-150",
    selected
      ? "border-encre bg-encre text-carte"
      : "border-trait bg-carte text-sourdine hover:text-encre",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export function chipClasses(className = ""): string {
  return [
    "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold text-encre",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}
