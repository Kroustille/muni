/**
 * « Fusion faite : tout est maintenant sur Camille. » (017 ui-routes § Merge flow): set just
 * before the merge (the merged page may move to the target on its own), shown by the target's
 * page for a few seconds. Module state survives client navigation; reading it never consumes
 * it, so a remount (or React's strict mode) shows the same message.
 */
export const MERGE_FLASH_MS = 5000;

let flash: { id: string; message: string; until: number } | null = null;

export function setMergeFlash(id: string, message: string, now = Date.now()): void {
  flash = { id, message, until: now + MERGE_FLASH_MS };
}

export function peekMergeFlash(id: string, now = Date.now()): string | null {
  return flash !== null && flash.id === id && now < flash.until ? flash.message : null;
}

export function clearMergeFlash(): void {
  flash = null;
}
