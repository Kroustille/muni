// Types for scripts/dev/affected-specs.mjs, so its unit tests typecheck (allowJs is off).
export interface AffectedMapRule {
  why: string;
  files: string[];
  specs: string[];
  exclusive?: boolean;
}
export interface AffectedMap {
  sets?: Record<string, string[]>;
  ignore?: string[];
  aliases?: Record<string, string[]>;
  overrides?: AffectedMapRule[];
}
export interface AffectedSelection {
  selected: AffectedSpec[];
  files: { file: string; outcome: string; specs: string[] }[];
  nothing: string | null;
}
export const E2E_DIR: string;
export const MAP_FILE: string;
export function globToRegExp(glob: string): RegExp;
export function specName(file: string): string;
export function specPath(name: string): string;
export function expandSpecPatterns(
  patterns: string[],
  specNames: string[],
  sets?: Record<string, string[]>,
): Set<string>;
export function segmentWords(segment: string): string[];
export function matchArea(
  words: string[],
  specNames: string[],
  aliases?: Record<string, string[]>,
  sets?: Record<string, string[]>,
): { key: string; specs: Set<string> } | null;
export function areasOf(
  file: string,
  specNames: string[],
  aliases?: Record<string, string[]>,
  sets?: Record<string, string[]>,
): { key: string; specs: Set<string> }[];
export function importTargets(file: string, source: string): string[];
export function importClosure(
  e2eSources: Record<string, string>,
): Map<string, Map<string, string | null>>;
export function selectAffectedSpecs(input: {
  changed: string[];
  e2eSources: Record<string, string>;
  map: AffectedMap;
}): AffectedSelection;
export function formatSelection(selection: AffectedSelection, header: string): string;
export function formatFiles(selection: AffectedSelection): string;

/** `rank`: 0 for a changed spec, then import, map, area and smoke. */
export type AffectedSpec = { spec: string; reasons: string[]; rank: number };
export function capSelection(
  selected: readonly AffectedSpec[],
  max: number,
  durations?: Record<string, number>,
): { kept: AffectedSpec[]; left: AffectedSpec[] };
