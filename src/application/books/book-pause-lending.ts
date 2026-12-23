import type { BookStatus } from "@/domain/item";

/** FR-B03: optional pages read while reading or paused. */
export function pagesReadApplicable(status: BookStatus): boolean {
  return status === "reading" || status === "paused";
}

export function normalizePagesReadForStatus(
  status: BookStatus,
  pagesRead: number | null,
): number | null {
  if (!pagesReadApplicable(status)) return null;
  return pagesRead;
}

/** « Marquer comme rendu »: no one, no date (the person and any legacy text). */
export function loanReturnPatch(): { loanedTo: null; loanedToPersonId: null; loanedAt: null } {
  return { loanedTo: null, loanedToPersonId: null, loanedAt: null };
}

export function parsePagesReadInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}
