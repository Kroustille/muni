import fr from "./fr.json";

export type MessageKey = keyof typeof fr;

export function t(key: MessageKey): string {
  return fr[key];
}

export type PluralCategory = "one" | "other";

/** Keys that exist as a `<base>_one` / `<base>_other` pair in the catalog. */
export type PluralMessageBase = {
  [K in MessageKey]: K extends `${infer Base}_one`
    ? `${Base}_other` extends MessageKey
      ? Base
      : never
    : never;
}[MessageKey];

/** French plural rule (CLDR): 0 and 1 (and anything below 2) take the singular. */
export function frPluralCategory(count: number): PluralCategory {
  return Math.abs(count) < 2 ? "one" : "other";
}

/**
 * Counted message: picks `<base>_one` or `<base>_other` for `count` and fills `{count}`
 * plus any extra `{name}` placeholders.
 */
export function tPlural(
  base: PluralMessageBase,
  count: number,
  params: Record<string, string | number> = {},
): string {
  const template = t(`${base}_${frPluralCategory(count)}` as MessageKey);
  return Object.entries({ ...params, count }).reduce(
    (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
    template,
  );
}
