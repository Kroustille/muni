import type { CodeProject } from "@/domain/code-project";
import { normalizeText } from "@/domain/text";

const collator = new Intl.Collator("fr", { sensitivity: "base" });

/**
 * Global search's « Projets » group (020 FR-032): live and archived projects whose name holds
 * the query, ignoring case and accents, in French alphabetical order.
 */
export function searchCodeProjects(projects: readonly CodeProject[], query: string): CodeProject[] {
  const needle = normalizeText(query.trim());
  if (needle === "") return [];
  return projects
    .filter((project) => project.deletedAt === null && normalizeText(project.name).includes(needle))
    .sort((a, b) => collator.compare(a.name, b.name));
}
