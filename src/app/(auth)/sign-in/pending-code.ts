import { MAGIC_LINK_TTL_MS } from "@/application/auth/magic-link";

/**
 * The address a sign-in code was last sent to, on this device only: iOS may reload the
 * installed app while Mail is open, and asking for a new code would replace the one just
 * read. Kept as long as the code lives; storage failures only lose the shortcut.
 */
export const PENDING_CODE_STORAGE_KEY = "muni-sign-in-code";

type PendingStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): PendingStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function pendingCodeValue(email: string, sentAtMs: number): string {
  return JSON.stringify({ email, sentAt: sentAtMs });
}

/** The stored address while its code may still be valid, or null. */
export function parsePendingCode(raw: string | null, nowMs: number): string | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as { email?: unknown; sentAt?: unknown };
    if (typeof value.email !== "string" || typeof value.sentAt !== "number") return null;
    const age = nowMs - value.sentAt;
    return age >= 0 && age < MAGIC_LINK_TTL_MS ? value.email : null;
  } catch {
    return null;
  }
}

export function savePendingCode(
  email: string,
  nowMs = Date.now(),
  storage: PendingStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(PENDING_CODE_STORAGE_KEY, pendingCodeValue(email, nowMs));
  } catch {
    // Without storage the code step is simply not offered again after a reload.
  }
}

export function loadPendingCode(
  nowMs = Date.now(),
  storage: PendingStorage | null = browserStorage(),
): string | null {
  try {
    return parsePendingCode(storage?.getItem(PENDING_CODE_STORAGE_KEY) ?? null, nowMs);
  } catch {
    return null;
  }
}

export function clearPendingCode(storage: PendingStorage | null = browserStorage()): void {
  try {
    storage?.removeItem(PENDING_CODE_STORAGE_KEY);
  } catch {
    // Nothing to forget.
  }
}
