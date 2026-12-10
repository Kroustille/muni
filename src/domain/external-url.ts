const HTTPS_URL_PATTERN = /^https:\/\/.+/i;

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!HTTPS_URL_PATTERN.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeHttpsUrl(value: string): string {
  const trimmed = value.trim();
  if (!isValidHttpsUrl(trimmed)) {
    throw new Error("invalid HTTPS URL");
  }
  return trimmed;
}

/**
 * The trimmed URL when it is a web address (http or https), else null: the guard before any
 * `href` or `window.open` built from stored data, so `javascript:` or `data:` never runs.
 */
export function safeExternalUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const { protocol } = new URL(trimmed);
    return protocol === "http:" || protocol === "https:" ? trimmed : null;
  } catch {
    return null;
  }
}
