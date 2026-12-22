import type { WeekActivity, WeekSentence } from "@/application/today/week-sentence";
import { t, tPlural, type MessageKey } from "@/i18n";

/** A run of the « Ta semaine » sentence; counts (« 2 films ») are `strong` (weight 600). */
export type SentenceSegment = { text: string; strong: boolean };

const SENTENCE_KEY: Record<1 | 2 | 3, MessageKey> = {
  1: "today.week.sentence1",
  2: "today.week.sentence2",
  3: "today.week.sentence3",
};

const SLOTS = ["a", "b", "c"] as const;

/** « **2 films** vus » → the bold count and the plain rest, from the text's `**` marks. */
export function markedSegments(text: string): SentenceSegment[] {
  return text
    .split(/(\*\*[^*]+\*\*)/u)
    .filter((part) => part !== "")
    .map((part) =>
      part.startsWith("**") && part.endsWith("**")
        ? { text: part.slice(2, -2), strong: true }
        : { text: part, strong: false },
    );
}

/** One part of the week, as the Fil de vie's summary also says it (027). */
export function activitySegments(activity: WeekActivity): SentenceSegment[] {
  return markedSegments(tPlural(`today.week.${activity.kind}`, activity.count));
}

/** Joins neighbouring plain runs so the sentence renders as few nodes as possible. */
function merge(segments: SentenceSegment[]): SentenceSegment[] {
  const merged: SentenceSegment[] = [];
  for (const segment of segments) {
    const last = merged.at(-1);
    if (last && !last.strong && !segment.strong) last.text += segment.text;
    else merged.push({ ...segment });
  }
  return merged;
}

/**
 * « **2 films** vus, **1 livre** terminé et **3 séances** de sport. Belle semaine. » — the
 * week in one sentence, as segments the card renders (bold counts) and screen readers read
 * as one line.
 */
export function weekSentenceSegments(week: WeekSentence): SentenceSegment[] {
  const activities = week.activities.slice(0, 3);
  if (activities.length === 0) return [];
  const template = t(SENTENCE_KEY[activities.length as 1 | 2 | 3]);
  const segments: SentenceSegment[] = [];
  for (const part of template.split(/(\{[abc]\})/u)) {
    if (part === "") continue;
    const slot = SLOTS.findIndex((name) => part === `{${name}}`);
    if (slot >= 0 && activities[slot]) segments.push(...activitySegments(activities[slot]));
    else segments.push({ text: part, strong: false });
  }
  if (week.closing) segments.push({ text: ` ${t("today.week.closing")}`, strong: false });
  return merge(segments);
}

/** The same sentence as plain text. */
export function weekSentenceText(week: WeekSentence): string {
  return weekSentenceSegments(week)
    .map((segment) => segment.text)
    .join("");
}
