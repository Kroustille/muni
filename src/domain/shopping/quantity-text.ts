import { UNIT_ALIASES, UNIT_SYMBOL, unitFromAlias, type QuantityUnit } from "../units";
import {
  DEFAULT_QUANTITY,
  decimalText,
  isDefaultQuantity,
  parseNumberInput,
  type ShoppingQuantity,
} from "./quantity";

/*
 * One token grammar shared by the typed-product reader (025 FR-013, FR-014) and the pre-025 text
 * reader (FR-028), so two devices reading the same text always agree.
 *
 * NUM: digits with an optional « , » or « . » decimal part, never next to « / » (a fraction) and
 * never followed by « % ». Its bounds (0 < n ≤ 9999, 2 decimals) are `parseNumberInput`'s.
 * UNIT: one of `UNIT_ALIASES`, case-insensitive, ending at a space or at the end (« l'eau » is not
 * a unit). MULT: « x », « X » or « × ».
 */
const NUM = String.raw`(\d+(?:[.,]\d+)?)(?![\d.,/]|\s?%)`;
const UNIT_WORDS = Object.keys(UNIT_ALIASES)
  .sort((a, b) => b.length - a.length)
  .join("|");
const UNIT = `(${UNIT_WORDS})(?=\\s|$)`;
const MULT = "[x×]";
/** What may follow a quantity: a space and the rest of the text, or nothing. */
const THEN_REST = "(?: (.+))?$";

type Form = { pattern: RegExp; num: number; unit?: number; rest: number; dropDe?: boolean };

const typed = (source: string) => new RegExp(source, "iu");

/** FR-013's forms, in order: the first that matches wins, so only one quantity is read. */
const TYPED_FORMS: readonly Form[] = [
  { pattern: typed(`^${MULT} ?${NUM}${THEN_REST}`), num: 1, rest: 2 },
  { pattern: typed(`^${NUM} ?${MULT}${THEN_REST}`), num: 1, rest: 2 },
  { pattern: typed(`^${NUM} ?${UNIT}${THEN_REST}`), num: 1, unit: 2, rest: 3, dropDe: true },
  { pattern: typed(`^${NUM}${THEN_REST}`), num: 1, rest: 2 },
  { pattern: typed(`^(.+) ${NUM} ?${UNIT}$`), num: 2, unit: 3, rest: 1 },
  { pattern: typed(`^(.+) ${MULT} ?${NUM}$`), num: 2, rest: 1 },
  { pattern: typed(`^(.+) ${NUM} ?${MULT}$`), num: 2, rest: 1 },
];

/** « de » or « d' » right after a unit (« 500 g de farine » → « farine »). */
const LEADING_DE = /^(?:de |d['’])(?=\S)/iu;
/** A rest that would make the number part of something else (« 1 000 g », « 0 % », « 1/2 »). */
const REST_REFUSED = /^[\d%/]/u;

export type TypedProduct = { name: string; quantity: ShoppingQuantity; read: boolean };

/**
 * Reads a product typed in quick add (FR-013, FR-014): « 2 kg pommes », « pommes 2kg », « 6 œufs »,
 * « lait x2 ». When no quantity can be read safely (« Pastis 51 », « 7up », « Yaourt 0 % », « 1/2 »,
 * « 12000 g »), the whole text is the name and the quantity is the default. The name keeps the
 * typed case; the text is trimmed and its spaces collapsed.
 */
export function readTypedProduct(text: string): TypedProduct {
  const normalized = text.replace(/\s+/gu, " ").trim();
  const notRead: TypedProduct = { name: normalized, quantity: DEFAULT_QUANTITY, read: false };
  for (const form of TYPED_FORMS) {
    const match = form.pattern.exec(normalized);
    if (!match) continue;
    let name = match[form.rest] ?? "";
    if (form.dropDe) name = name.replace(LEADING_DE, "");
    const number = parseNumberInput(match[form.num]);
    if (name === "" || REST_REFUSED.test(name) || !number.ok) return notRead;
    const unit: QuantityUnit = form.unit === undefined ? "piece" : unitOf(match[form.unit]);
    return { name, quantity: { hundredths: number.hundredths, unit, note: null }, read: true };
  }
  return notRead;
}

const LEGACY_MULTIPLIER = new RegExp(`^(?:${MULT}\\s*${NUM}|${NUM}\\s*${MULT})$`, "iu");
/** A leading number, with an optional unit, ending at a space, a « · » or the end. */
const LEGACY_HEAD = new RegExp(`^${NUM}(?:\\s*(${UNIT_WORDS})(?=[\\s·]|$))?(?=[\\s·]|$)`, "iu");

/**
 * Reads a pre-025 free-text quantity (FR-028, US5-1): the whole text when it is a number, with or
 * without a unit, or a multiplier; else a leading number and unit with the rest as the précision
 * (« 2 paquets » → 2, « paquets »; « 1 · bio » → 1, « bio »); else the default, with the whole
 * text kept verbatim as the précision (« un peu », « 1/2 »). Nothing is ever dropped (SC-006).
 */
export function readLegacyQuantity(text: string | null): ShoppingQuantity {
  const trimmed = (text ?? "").trim();
  if (trimmed === "") return DEFAULT_QUANTITY;
  const verbatim: ShoppingQuantity = { ...DEFAULT_QUANTITY, note: trimmed };

  const multiplier = LEGACY_MULTIPLIER.exec(trimmed);
  if (multiplier) {
    const number = parseNumberInput(multiplier[1] ?? multiplier[2]);
    return number.ok ? { hundredths: number.hundredths, unit: "piece", note: null } : verbatim;
  }

  const head = LEGACY_HEAD.exec(trimmed);
  if (!head) return verbatim;
  const number = parseNumberInput(head[1]);
  if (!number.ok) return verbatim;
  const amount = { hundredths: number.hundredths, unit: head[2] ? unitOf(head[2]) : "piece" };
  const rest = trimmed.slice(head[0].length).trimStart();
  if (rest === "") return { ...amount, note: null };
  if (rest.startsWith("·")) return { ...amount, note: rest.slice(1).trim() || null };
  return REST_REFUSED.test(rest) ? verbatim : { ...amount, note: rest };
}

/**
 * The text 025 keeps in the pre-025 `quantity` field, so an older build shows a readable quantity
 * (plan D4): « 2 kg » (with a non-breaking space), « 3 », « 1,5 L · le moins cher », « 1 · bio »
 * at the default with a précision, null at the default without one.
 * `readLegacyQuantity(legacyQuantityText(q))` gives `q` back for every valid quantity.
 */
export function legacyQuantityText(q: ShoppingQuantity): string | null {
  const note = q.note?.trim() || null;
  if (isDefaultQuantity(q) && note === null) return null;
  const number = decimalText(q.hundredths);
  const amount = q.unit === "piece" ? number : `${number}\u00a0${UNIT_SYMBOL[q.unit]}`;
  return note === null ? amount : `${amount} · ${note}`;
}

function unitOf(alias: string): QuantityUnit {
  return unitFromAlias(alias) ?? "piece";
}
