/**
 * 021 US5 (FR-049 to FR-051): the récap's « Idées » section, « 8 idées notées, 2 réalisées ».
 * Pure: the caller supplies each idea's Europe/Paris days. Ideas are not récap domain events, so
 * Fil de vie, « Ta semaine » and the heatmap never see them.
 */

export type IdeaRecapEntry = {
  id: string;
  /** The display title (first line of the text). */
  title: string;
  /** `YYYY-MM-DD`: the day the idea was noted. */
  notedOn: string;
  /** `YYYY-MM-DD`: the day of its state stamp when it is réalisée, else null. */
  realizedOn: string | null;
  deleted: boolean;
};

export type IdeasRecapLine = { id: string; title: string; realizedOn: string };

export type IdeasRecap = {
  /** Ideas noted in the period. */
  noted: number;
  /** Ideas realised in the period, wherever they were noted. */
  realized: number;
  /** One line per idea realised in the period, newest first. */
  lines: IdeasRecapLine[];
};

const within = (day: string, range: { startDate: string; endDate: string }): boolean =>
  day >= range.startDate && day <= range.endDate;

/** The period's ideas; null when none was noted or realised in it (the section is hidden). */
export function summarizeIdeas(
  entries: readonly IdeaRecapEntry[],
  range: { startDate: string; endDate: string },
): IdeasRecap | null {
  const live = entries.filter((entry) => !entry.deleted);
  const noted = live.filter((entry) => within(entry.notedOn, range)).length;
  const lines = live
    .filter((entry) => entry.realizedOn !== null && within(entry.realizedOn, range))
    .map((entry) => ({ id: entry.id, title: entry.title, realizedOn: entry.realizedOn! }))
    .sort((a, b) => {
      if (a.realizedOn !== b.realizedOn) return a.realizedOn < b.realizedOn ? 1 : -1;
      return a.title.localeCompare(b.title, "fr");
    });
  if (noted === 0 && lines.length === 0) return null;
  return { noted, realized: lines.length, lines };
}
