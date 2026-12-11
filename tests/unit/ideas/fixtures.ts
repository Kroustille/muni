import { newItem, type Item, type NewItemInput } from "@/domain/item";

/**
 * 021 fixtures: ideas in every state, the SC-004 text fixtures and a fixed clock. Day keys are
 * Europe/Paris calendar days (« Aujourd'hui »).
 */

/** 2026-12-10 10:00 in Paris. */
export const FIXED_NOW = Date.parse("2026-12-10T09:00:00.000Z");
export const TODAY = "2026-12-10";

/** The day key `days` after `day` (negative: before), on UTC day numbers. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** An ISO instant at 10:00 UTC on the day `days` before `day` (11:00 in Paris, same day). */
export function instantDaysBefore(days: number, day: string = TODAY): string {
  return `${addDays(day, -days)}T10:00:00.000Z`;
}

let counter = 0;

/** A deterministic uuid; `seed` keeps ids ordered (« a… » before « b… ») when tests need it. */
export function ideaId(seed?: string): string {
  if (seed !== undefined) return `${seed.padEnd(8, "0").slice(0, 8)}-0000-4000-8000-000000000021`;
  counter += 1;
  return `00000021-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
}

const STAMP = "1765357200000-0-dev1";

/** An open idea noted today, title and text stamped together. */
export function buildIdea(
  overrides: Partial<Omit<NewItemInput, "type">> & Partial<Pick<Item, "deletedAt">> = {},
): Item {
  const { deletedAt, ...input } = overrides;
  const notes = input.notes ?? "Repeindre le banc du jardin en bleu\ndemander de la peinture";
  const item = newItem({
    id: ideaId(),
    title: notes.split("\n")[0]!,
    createdAt: instantDaysBefore(0),
    status: "open",
    ...input,
    notes,
    type: "idea",
  });
  return {
    ...item,
    deletedAt: deletedAt ?? null,
    fieldsUpdatedAt: { title: STAMP, notes: STAMP, status: STAMP },
  };
}

/** One idea per state the list, the card and the récap must handle. */
export function ideasInEveryState(): Record<
  "open" | "nullStatus" | "realized" | "archived" | "deleted" | "snoozed" | "resurfaced",
  Item
> {
  return {
    open: buildIdea({ notes: "Une idée ouverte" }),
    nullStatus: { ...buildIdea({ notes: "Une idée sans statut" }), status: null },
    realized: buildIdea({ notes: "Une idée réalisée", status: "realized" }),
    archived: buildIdea({ notes: "Une idée archivée", status: "archived" }),
    deleted: buildIdea({ notes: "Une idée supprimée", deletedAt: instantDaysBefore(1) }),
    snoozed: buildIdea({ notes: "Une idée en sommeil", snoozedUntil: addDays(TODAY, 30) }),
    resurfaced: buildIdea({ notes: "Une idée revenue", resurfacedOn: TODAY }),
  };
}

export type TextFixture = {
  name: string;
  raw: string;
  /** The stored `notes`, or null when the text is refused. */
  notes: string | null;
  issue: "empty" | "too_long" | null;
  /** The derived title, when the text is accepted. */
  title?: string;
};

const LONG_WORDS = Array.from({ length: 400 }, (_, index) => `mot${index}`).join(" ");
const LONG_UNBROKEN = "x".repeat(2_000);

/** The title of a long line: the first 119 code points up to the last space, then « … ». */
function clipped(line: string): string {
  const head = Array.from(line).slice(0, 119).join("");
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).trimEnd()}…`;
}

/** SC-004: at least 20 fixtures for FR-011 to FR-013. */
export const TEXT_FIXTURES: readonly TextFixture[] = [
  {
    name: "one line",
    raw: "Repeindre le banc",
    notes: "Repeindre le banc",
    issue: null,
    title: "Repeindre le banc",
  },
  {
    name: "two lines",
    raw: "Repeindre le banc\nacheter du bleu",
    notes: "Repeindre le banc\nacheter du bleu",
    issue: null,
    title: "Repeindre le banc",
  },
  {
    name: "leading blank lines and trailing spaces (data-model example)",
    raw: "  \n\nRepeindre le banc\nacheter du bleu \n ",
    notes: "Repeindre le banc\nacheter du bleu",
    issue: null,
    title: "Repeindre le banc",
  },
  {
    name: "CRLF line endings",
    raw: "Un\r\nDeux",
    notes: "Un\nDeux",
    issue: null,
    title: "Un",
  },
  {
    name: "old Mac CR line endings",
    raw: "Un\rDeux\rTrois",
    notes: "Un\nDeux\nTrois",
    issue: null,
    title: "Un",
  },
  {
    name: "mixed CRLF and LF with a blank line",
    raw: "Titre\r\n\r\nCorps\nfin",
    notes: "Titre\n\nCorps\nfin",
    issue: null,
    title: "Titre",
  },
  {
    name: "inner blank lines kept",
    raw: "A\n\n\nB",
    notes: "A\n\n\nB",
    issue: null,
    title: "A",
  },
  {
    name: "five lines with one blank line",
    raw: "Ligne 1\nLigne 2\n\nLigne 4\nLigne 5",
    notes: "Ligne 1\nLigne 2\n\nLigne 4\nLigne 5",
    issue: null,
    title: "Ligne 1",
  },
  {
    name: "inner spaces kept in notes, collapsed in the title",
    raw: "Un   deux\t\ttrois\n  indenté",
    notes: "Un   deux\t\ttrois\n  indenté",
    issue: null,
    title: "Un deux trois",
  },
  {
    name: "emoji at the start (data-model example)",
    raw: "🌱 Semer des radis\n",
    notes: "🌱 Semer des radis",
    issue: null,
    title: "🌱 Semer des radis",
  },
  {
    name: "tabs and spaces around",
    raw: "\t  Idée en tabulation \t",
    notes: "Idée en tabulation",
    issue: null,
    title: "Idée en tabulation",
  },
  {
    name: "non-breaking spaces around",
    raw: " Insécables ",
    notes: "Insécables",
    issue: null,
    title: "Insécables",
  },
  {
    name: "exactly 120 code points",
    raw: "a".repeat(120),
    notes: "a".repeat(120),
    issue: null,
    title: "a".repeat(120),
  },
  {
    name: "121 code points without a space",
    raw: "a".repeat(121),
    notes: "a".repeat(121),
    issue: null,
    title: `${"a".repeat(119)}…`,
  },
  {
    name: "a long dictated line is cut at the last space",
    raw: LONG_WORDS,
    notes: LONG_WORDS,
    issue: null,
    title: clipped(LONG_WORDS),
  },
  {
    name: "a 2 000-character single line with no space",
    raw: LONG_UNBROKEN,
    notes: LONG_UNBROKEN,
    issue: null,
    title: `${"x".repeat(119)}…`,
  },
  {
    name: "emoji around the cut are never split",
    raw: "😀".repeat(130),
    notes: "😀".repeat(130),
    issue: null,
    title: `${"😀".repeat(119)}…`,
  },
  {
    name: "a long first line and a second line",
    raw: `${LONG_WORDS}\nseconde ligne`,
    notes: `${LONG_WORDS}\nseconde ligne`,
    issue: null,
    title: clipped(LONG_WORDS),
  },
  {
    name: "accents and apostrophes",
    raw: "L'été à Évian\nça m'a plu",
    notes: "L'été à Évian\nça m'a plu",
    issue: null,
    title: "L'été à Évian",
  },
  {
    name: "exactly 50 000 characters",
    raw: "b".repeat(50_000),
    notes: "b".repeat(50_000),
    issue: null,
    title: `${"b".repeat(119)}…`,
  },
  { name: "empty", raw: "", notes: null, issue: "empty" },
  { name: "only spaces", raw: "    ", notes: null, issue: "empty" },
  { name: "only line breaks", raw: "\n\n\r\n", notes: null, issue: "empty" },
  { name: "spaces and line breaks", raw: " \n \t \n ", notes: null, issue: "empty" },
  { name: "50 001 characters", raw: "c".repeat(50_001), notes: null, issue: "too_long" },
  {
    name: "50 000 characters once trimmed",
    raw: `\n  ${"d".repeat(50_000)}  \n`,
    notes: "d".repeat(50_000),
    issue: null,
    title: `${"d".repeat(119)}…`,
  },
];
