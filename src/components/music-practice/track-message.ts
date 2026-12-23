import { t } from "@/i18n";

/** « Piste liée ajoutée », « modifiée » or « retirée ». */
export function trackMessage(was: string | null, is: string | null): string {
  if (is === null) return t("musicPractice.track.removed");
  return t(was === null ? "musicPractice.track.added" : "musicPractice.track.saved");
}
