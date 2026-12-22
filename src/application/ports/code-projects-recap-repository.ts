/** One day of code as the récap reads it (020 data-model § Récap), with its project. */
export type CodeProgressRecapRow = {
  id: string;
  projectId: string;
  projectName: string;
  progressOn: string;
  note: string | null;
  /** 027: the owner recorded the day; false when only realized ideas hold it. */
  recorded: boolean;
  /** The project was deleted: the row counts nowhere (FR-017). */
  parentDeleted: boolean;
  /** 024: the project's ideas realized on that day (none on a day only recorded). */
  realizedIdeas?: readonly { id: string; title: string }[];
};

/** Projets de code for Récap, Fil de vie, Réalisations and « Ta semaine » (020). */
export type CodeProjectsRecapRepository = {
  /** Live progress whose day is in `[from, to]` (inclusive calendar days). */
  listProgressInRange(from: string, to: string): Promise<CodeProgressRecapRow[]>;
  /**
   * 024: ids of the live projects (archived included): an idea of one of them is not a free idea,
   * so the « Idées » récap leaves it out (FR-021). Without it, every idea counts there.
   */
  liveProjectIds?(): Promise<ReadonlySet<string>>;
};

export const emptyCodeProjectsRecapRepository: CodeProjectsRecapRepository = {
  async listProgressInRange() {
    return [];
  },
};
