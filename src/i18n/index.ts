import fr from "./fr.json";

export type MessageKey = keyof typeof fr;

/** Values for a message's `{name}` placeholders. */
export type MessageVars = Readonly<Record<string, string | number>>;

/**
 * Fills every `{name}` placeholder that has a value in `vars`; a placeholder without one stays
 * visible, so a missing value shows up in the UI instead of an empty gap.
 */
function interpolate(template: string, vars: MessageVars): string {
  return template.replace(/\{(\w+)\}/gu, (placeholder, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : placeholder,
  );
}

/** French message for `key`, with its `{name}` placeholders filled from `vars` (016 R11). */
export function t(key: MessageKey, vars?: MessageVars): string {
  const template = fr[key];
  return vars === undefined ? template : interpolate(template, vars);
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
  params: MessageVars = {},
): string {
  return t(`${base}_${frPluralCategory(count)}` as MessageKey, { ...params, count });
}
