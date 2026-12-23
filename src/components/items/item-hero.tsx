"use client";

import type { ReactNode } from "react";

import { LIST_TYPE_VISUAL, type DomainId } from "@/components/list-type-visual";
import { Chip } from "@/components/ui/Chip";
import { chipClasses } from "@/components/ui/chip-styles";
import { Cover } from "@/components/ui/Cover";
import { Stars } from "@/components/ui/Stars";
import type { ItemType } from "@/domain/item";
import { t } from "@/i18n";

/** The pieces of an item's header (016 US6). Each takes values and callbacks, no item to save. */

/** Cover on the left, the lines beside it, the stars at the bottom. */
export function ItemHero({
  cover,
  stars,
  children,
}: {
  cover: ReactNode;
  /** Beside the cover, or across under it where five 44 px stars do not fit there (320 px). */
  stars?: ReactNode;
  /** Title, author, « Conseillé par », chips. */
  children: ReactNode;
}) {
  return (
    <section className="@container">
      <div
        className="grid grid-cols-[92px_minmax(0,1fr)] grid-rows-[1fr_auto] items-end gap-x-3 @max-[14rem]:grid-cols-1"
        data-testid="detail-hero"
      >
        {cover}
        {/* Under the cover when large text, or the narrow panel at 768 px, would cut the title's words. */}
        <div className="flex min-w-0 flex-col items-start gap-1.5 @max-[14rem]:mt-3">
          {children}
        </div>
        {stars}
      </div>
    </section>
  );
}

/** The cover or its placeholder; a shopping item has its type's icon. */
export function HeroCover({
  type,
  title,
  src,
  className = "",
}: {
  type: ItemType;
  title: string;
  /** `itemCoverSrc(item)`; null keeps the placeholder. */
  src: string | null;
  className?: string;
}) {
  const visual = LIST_TYPE_VISUAL[type];
  const Icon = visual.icon;
  if (type === "shopping") {
    return (
      <span
        aria-hidden
        className={`row-span-2 flex size-[92px] items-center justify-center rounded-card @max-[14rem]:row-span-1 ${className}`}
        style={{ backgroundColor: visual.accentSoft, color: visual.accentColor }}
      >
        <Icon className="size-10" strokeWidth={1.5} />
      </span>
    );
  }
  return (
    <Cover
      title={title}
      domain={visual.domain}
      src={src}
      size="m"
      className={`row-span-2 shadow-carte @max-[20rem]:row-span-1 ${className}`}
    />
  );
}

/** The look of the title, for a page that edits it in place too. */
export const HERO_TITLE_CLASS =
  "max-w-full font-display text-[1.5rem] leading-[1.1] font-extrabold tracking-[-0.01em] break-words";

export function HeroTitle({ level, children }: { level: 1 | 2; children: ReactNode }) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <Heading className={HERO_TITLE_CLASS} data-testid="detail-title">
      {children}
    </Heading>
  );
}

/** « Hervé Le Tellier · 2020 ». */
export function HeroCreator({ children }: { children: ReactNode }) {
  return <p className="text-[0.8125rem] leading-snug font-medium text-sourdine">{children}</p>;
}

/** « Conseillé par Camille ». */
export function HeroRecommender({ children }: { children: ReactNode }) {
  return (
    <p data-testid="detail-recommended-by" className="text-[0.8125rem] leading-snug text-sourdine">
      {children}
    </p>
  );
}

/** « En cours · p. 212 » and « Pas encore chez moi »; nothing when there is neither. */
export function HeroChips({
  domain,
  status,
  notOwned,
  touched = (chip) => chip,
}: {
  domain: DomainId;
  /** `statusChipLabel(item, ctx)`. */
  status: string | null;
  notOwned: boolean;
  /** Puts the status chip in the field it opens, when it can be touched. */
  touched?: (chip: ReactNode) => ReactNode;
}) {
  if (!status && !notOwned) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
      {status
        ? touched(
            <span data-testid="detail-status-chip">
              <Chip domain={domain}>{status}</Chip>
            </span>,
          )
        : null}
      {notOwned ? (
        <span
          data-testid="detail-not-owned"
          className={chipClasses("border border-trait bg-brume")}
        >
          {t("books.wishlist.notOwned")}
        </span>
      ) : null}
    </div>
  );
}

/** Goes in the `stars` slot of `ItemHero`, only where `ratingApplies(item)`. */
export function HeroStars({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rating: number | null) => void;
}) {
  return (
    <div
      data-testid="detail-stars"
      data-field="stars"
      data-pattern="choice"
      className="col-start-2 mt-1.5 -ml-2.5 @max-[20rem]:col-span-full"
    >
      <Stars value={value} onChange={onChange} />
    </div>
  );
}
