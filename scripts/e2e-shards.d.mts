// Types for scripts/e2e-shards.mjs, so its unit tests typecheck (allowJs is off).
export type E2eDurations = Record<string, number>;
export function listSpecs(): string[];
export function loadDurations(): E2eDurations;
export function planShards(specs: string[], durations: E2eDurations, total: number): string[][];
export function readDurations(log: string): E2eDurations;
