import type { ShareView } from "@/application/wishlist/wishlist-share-client";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";
import { formatTimestampDateFr } from "@/i18n/format";

export type ShareClock = { today: string; timeZone: string };

/** The device's day and time zone, for the dates the server returns in UTC. */
export function deviceShareClock(): ShareClock {
  return {
    today: localCalendarDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

/** « 10 mars 2027 » (« 24 déc. » within the current year), in the device's time zone. */
export function shareDateLabel(iso: string, clock: ShareClock): string {
  return formatTimestampDateFr(iso, clock.today, clock.timeZone);
}

/**
 * Puts `date` into a `{date}` template. An abbreviated month already ends the date with its own
 * full stop (« 1er déc. »): the template's sentence-ending one is then dropped.
 */
export function withShareDate(template: string, date: string): string {
  const slot = date.endsWith(".") && template.includes("{date}.") ? "{date}." : "{date}";
  return template.replace(slot, date);
}

/**
 * The one line of the « Pas chez moi » card and of Réglages › Liste d'envies. Before the server
 * answered (loading, offline, error) it shows the no-link line: the card never guesses.
 */
export function shareStatusLine(view: ShareView, clock: ShareClock): string {
  switch (view.kind) {
    case "active":
      return withShareDate(
        t("wishlist.share.card.active"),
        shareDateLabel(view.share.expiresAt, clock),
      );
    case "expired":
      return withShareDate(
        t("wishlist.share.expired"),
        shareDateLabel(view.share.expiresAt, clock),
      );
    case "invalidated":
      return t("wishlist.share.invalidated");
    case "unavailable":
      return t("wishlist.share.unavailable");
    default:
      return t("wishlist.share.card.none");
  }
}
