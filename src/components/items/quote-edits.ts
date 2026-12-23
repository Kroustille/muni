import { textRulesOf } from "@/application/direct-edit/text-rules";
import type { FieldEdit, OwnerRef } from "@/application/direct-edit/types";
import { t } from "@/i18n";

export type QuoteKind = Extract<OwnerRef["kind"], "book_quote" | "movie_quote">;

/** Why a citation can't be saved. `giveBack`: emptied, it closes on its stored words. */
export type QuoteRefusal = { error: string; giveBack?: true };

const over = (kind: QuoteKind, field: string, text: string): boolean =>
  text.length > (textRulesOf(kind, field)?.max ?? Number.POSITIVE_INFINITY);

/** The words with their page, or their context: one write for both (028 FR-016). */
export function quoteEdit(
  owner: { kind: QuoteKind; id: string },
  words: string,
  second: string,
): FieldEdit | QuoteRefusal {
  const text = words.trim();
  const beside = second.trim();
  if (text === "") return { error: t("edit.quote.blank"), giveBack: true };
  if (over(owner.kind, "text", text)) return { error: t("edit.quote.tooLong") };
  if (owner.kind === "movie_quote") {
    if (over(owner.kind, "context", beside)) return { error: t("edit.quote.contextTooLong") };
    return {
      owner: { kind: "movie_quote", id: owner.id },
      change: () => ({ text, context: beside || null }),
    };
  }
  const page = beside === "" ? null : /^\d+$/u.test(beside) ? Number(beside) : 0;
  if (page !== null && (page < 1 || !Number.isSafeInteger(page)))
    return { error: t("edit.quote.page") };
  return { owner: { kind: "book_quote", id: owner.id }, change: () => ({ text, page }) };
}

/**
 * The citations to show: the stored ones, and the one being edited even when another device has
 * just deleted it. Its words stay on screen, with « Restaurer ».
 */
export function shownQuotes<Q extends { id: string }>(
  stored: readonly Q[],
  before: readonly Q[],
  editedId: string | null,
): Q[] {
  const at = before.findIndex(({ id }) => id === editedId);
  if (at === -1 || stored.some(({ id }) => id === editedId)) return [...stored];
  return [...stored.slice(0, at), before[at]!, ...stored.slice(at)];
}

const NAMED = 40;

/** « la citation « Le pire n'est jamais… » »: each button of the list has its own name. */
export function quoteName(text: string): string {
  const line = text.trim().replace(/\s+/gu, " ");
  const words = line.length <= NAMED ? line : `${line.slice(0, NAMED).replace(/\s+\S*$/u, "")}…`;
  return t("edit.name.quoteNamed", { words });
}
