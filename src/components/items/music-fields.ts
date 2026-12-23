import { isValidHttpsUrl } from "@/domain/external-url";
import { ITEM_TEXT_MAX_LENGTH } from "@/domain/item-limits";
import { RELEASE_YEARS } from "@/domain/item-movie";
import { t } from "@/i18n";

/** What is typed in the year of a track: null when emptied, or why it can't be one. */
export function parseReleaseYear(text: string): number | null | { error: string } {
  const typed = text.trim();
  if (typed === "") return null;
  const year = /^\d+$/u.test(typed) ? Number(typed) : Number.NaN;
  const { min, max } = RELEASE_YEARS;
  return year >= min && year <= max ? year : { error: t("edit.year.invalid", { min, max }) };
}

/** Why this address can't be saved, or null. The item's own rule refuses it without a word. */
export function musicLinkIssue(url: string): string | null {
  if (!isValidHttpsUrl(url)) return t("edit.link.invalid");
  return url.length > ITEM_TEXT_MAX_LENGTH ? t("validation.textTooLong") : null;
}
