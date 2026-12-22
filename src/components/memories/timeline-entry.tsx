import Link from "next/link";
import type { ReactNode } from "react";

import { coverPathFor } from "@/application/covers/cover-path";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import type { TimelineEntry } from "@/application/memories-growth/timeline";
import { domainColor, domainTint, type DomainId } from "@/components/list-type-visual";
import { Cover } from "@/components/ui/Cover";
import { Stars } from "@/components/ui/Stars";
import { t } from "@/i18n";
import { CardLinkChips, FavouriteMark, MoodPill, PlaceChip } from "./souvenir-chips";
import { linkKey } from "./souvenir-format";
import {
  timelineEntryHref,
  timelineEntryMeta,
  timelineEntryVisual,
  type TimelineEntryVisual,
} from "./timeline-format";

/** Souvenir-coloured graphics use `aube-vif`: `aube` itself is under 3:1 on light grounds. */
export function timelineDotColor(domain: DomainId): string {
  return domain === "souvenirs" ? "var(--aube-vif)" : domainColor(domain);
}

/** Souvenirs and réalisations wear the aube motif reserved for moments (design spec § 7). */
const MOMENT =
  "rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_75%)]";
const PLAIN = "rounded-card border border-trait bg-carte";
const INTERACTIVE = "transition-colors duration-150 hover:border-sourdine";

/** Swatch + label: the entry's domain, never told by colour alone (récap legend colours). */
function KindLabel({ visual, moment }: { visual: TimelineEntryVisual; moment?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-semibold"
      style={{ color: moment ? "var(--aube-texte)" : "var(--sourdine)" }}
      data-testid="timeline-entry-kind"
      data-domain={visual.domain}
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-[3px]"
        style={{ backgroundColor: timelineDotColor(visual.domain) }}
      />
      {visual.label}
    </span>
  );
}

function EntryLink({
  href,
  className,
  children,
}: {
  href: string | null;
  className: string;
  children: ReactNode;
}) {
  if (href === null) return <div className={className}>{children}</div>;
  return (
    <Link href={href} className={`${className} ${INTERACTIVE}`} data-testid="timeline-entry-link">
      {children}
    </Link>
  );
}

function SouvenirEntry({
  entry,
  resolvedLinks,
}: {
  entry: Extract<TimelineEntry, { kind: "souvenir" }>;
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
}) {
  const visual = timelineEntryVisual(entry);
  const links = entry.links
    .map((link) => resolvedLinks.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);
  const hasChips = entry.mood !== null || entry.place !== null || links.length > 0;
  return (
    <EntryLink
      href={timelineEntryHref(entry)}
      className={`flex flex-col gap-1.5 p-4 text-encre ${MOMENT}`}
    >
      <span className="flex items-center justify-between gap-2">
        <KindLabel visual={visual} moment />
        {entry.favourite ? <FavouriteMark /> : null}
      </span>
      <span className="font-display text-[1.0625rem] leading-snug font-bold break-words">
        {entry.title}
      </span>
      {entry.body ? (
        <span
          className="line-clamp-4 font-voice text-[0.9375rem] leading-[1.4] break-words whitespace-pre-line"
          data-testid="timeline-souvenir-body"
        >
          {entry.body}
        </span>
      ) : null}
      {hasChips ? (
        <span className="mt-1 flex flex-wrap gap-1.5">
          {entry.mood ? <MoodPill mood={entry.mood} /> : null}
          {entry.place ? <PlaceChip place={entry.place} /> : null}
          <CardLinkChips links={links} />
        </span>
      ) : null}
    </EntryLink>
  );
}

function MilestoneEntry({
  entry,
}: {
  entry: Extract<TimelineEntry, { kind: "achievement" | "goal_completed" }>;
}) {
  const visual = timelineEntryVisual(entry);
  const Icon = visual.icon;
  return (
    <EntryLink
      href={timelineEntryHref(entry)}
      // The words go under the icon when large text leaves them less than 7 rem beside it.
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 p-3 text-encre ${entry.kind === "achievement" ? MOMENT : PLAIN}`}
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-aube-pale text-aube-texte"
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 grow basis-28 flex-col gap-0.5">
        <KindLabel visual={visual} moment />
        <span className="font-display text-base leading-snug font-bold break-words">
          {entry.title}
        </span>
      </span>
    </EntryLink>
  );
}

/** Domain icon on its soft tint, for the lines without a cover. */
function IconTile({ visual }: { visual: TimelineEntryVisual }) {
  const Icon = visual.icon;
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
      style={{ backgroundColor: domainTint(visual.domain), color: domainColor(visual.domain) }}
    >
      <Icon className="size-[1.125rem]" strokeWidth={1.75} />
    </span>
  );
}

/**
 * What happened, its title on two lines at most, and its secondary line when it has one. It goes
 * under the icon or the cover when large text leaves it less than 7 rem beside them.
 */
function LineText({
  visual,
  title,
  meta,
}: {
  visual: TimelineEntryVisual;
  title: string;
  meta: string | null;
}) {
  return (
    <span className="flex min-w-0 grow basis-28 flex-col gap-0.5">
      <KindLabel visual={visual} />
      <span className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold break-words">
        {title}
      </span>
      {meta ? <span className="truncate text-[0.8125rem] text-sourdine">{meta}</span> : null}
    </span>
  );
}

/** The stars go under the title when large text leaves them no room beside it. */
const LINE = `flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-encre ${PLAIN}`;

function DomainEntry({ entry }: { entry: Extract<TimelineEntry, { kind: "domain" }> }) {
  const visual = timelineEntryVisual(entry);
  const { achievement, item } = entry;
  const showCover = item !== null && (item.type === "book" || item.type === "movie");
  const rating = item?.rating ?? null;
  return (
    <EntryLink href={timelineEntryHref(entry)} className={LINE}>
      {showCover ? (
        <Cover title={achievement.title} domain={visual.domain} src={coverPathFor(item)} />
      ) : (
        <IconTile visual={visual} />
      )}
      <LineText visual={visual} title={achievement.title} meta={timelineEntryMeta(entry)} />
      {rating !== null && rating > 0 ? (
        <span className="shrink-0">
          <Stars value={rating} size="sm" />
        </span>
      ) : null}
    </EntryLink>
  );
}

/** « Idée réalisée », the idea, and its project when it has one (027 FR-005). */
function IdeaRealizedEntry({
  entry,
}: {
  entry: Extract<TimelineEntry, { kind: "idea_realized" }>;
}) {
  const visual = timelineEntryVisual(entry);
  return (
    <EntryLink href={timelineEntryHref(entry)} className={LINE}>
      <IconTile visual={visual} />
      <LineText visual={visual} title={entry.title} meta={timelineEntryMeta(entry)} />
    </EntryLink>
  );
}

/**
 * « Lecture · Dune · p. 212 »: one slim line, lighter than what was finished (026 FR-015). Narrow
 * for its text (large text on a phone), the title goes under, across: it would be left no room.
 */
function ReadingEntry({ entry }: { entry: Extract<TimelineEntry, { kind: "reading" }> }) {
  return (
    <div className="@container">
      <EntryLink
        href={timelineEntryHref(entry)}
        className="flex min-h-11 items-center gap-x-1.5 rounded-card border border-transparent px-3 text-encre @max-[12rem]:flex-wrap"
      >
        <span className="flex shrink-0">
          <KindLabel visual={timelineEntryVisual(entry)} />
        </span>
        <span className="text-sourdine @max-[12rem]:hidden">·</span>
        <span className="min-w-0 truncate text-[0.9375rem] @max-[12rem]:order-last @max-[12rem]:line-clamp-2 @max-[12rem]:basis-full @max-[12rem]:whitespace-normal">
          {entry.title}
        </span>
        {entry.page ? (
          <span className="shrink-0 text-[0.8125rem] text-sourdine">
            · {t("detail.quotes.pageShort", { page: entry.page })}
          </span>
        ) : null}
      </EntryLink>
    </div>
  );
}

/** One moment of the fil de vie, opening its source when it has a page. */
export function TimelineEntryCard({
  entry,
  resolvedLinks,
}: {
  entry: TimelineEntry;
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
}) {
  switch (entry.kind) {
    case "souvenir":
      return <SouvenirEntry entry={entry} resolvedLinks={resolvedLinks} />;
    case "achievement":
    case "goal_completed":
      return <MilestoneEntry entry={entry} />;
    case "domain":
      return <DomainEntry entry={entry} />;
    case "idea_realized":
      return <IdeaRealizedEntry entry={entry} />;
    case "reading":
      return <ReadingEntry entry={entry} />;
  }
}
