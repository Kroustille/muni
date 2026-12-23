"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import {
  isTabActive,
  nextTabIndex,
  revealScrollLeft,
  type TabMatch,
} from "@/components/ui/segmented-tabs-logic";

/**
 * Labels never wrap; a track wider than the screen scrolls sideways (design spec § 8), the
 * selected segment kept whole in view.
 */
const TRACK =
  "flex gap-1 overflow-x-auto rounded-control border border-trait bg-carte p-[3px] [scrollbar-width:none]";

/** Keeps the selected segment (`selector`) whole in a track that scrolls (320 px phones). */
function useRevealSelected(track: RefObject<HTMLElement | null>, selector: string, key: string) {
  useLayoutEffect(() => {
    const element = track.current;
    const selected = element?.querySelector<HTMLElement>(selector);
    if (!element || !selected) return;
    const trackBox = element.getBoundingClientRect();
    const box = selected.getBoundingClientRect();
    const left = revealScrollLeft(
      {
        scrollLeft: element.scrollLeft,
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
      },
      { left: box.left - trackBox.left + element.scrollLeft, width: box.width },
    );
    if (left !== null) element.scrollTo({ left });
  }, [track, selector, key]);
}

/** « Lu » still makes a target of 44 px in a track that scrolls; the segment never cuts its label. */
const LABEL = "min-w-5";

function itemClasses(active: boolean): string {
  return `flex min-h-11 flex-1 items-center justify-center rounded-[0.6rem] px-3 text-center text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
    active ? "bg-encre text-carte" : "text-sourdine hover:text-encre"
  }`;
}

export type SegmentedLink = {
  href: string;
  label: string;
  /** `exact` (default) or `prefix` to stay active on nested pages. */
  match?: TabMatch;
  testId?: string;
};

export type SegmentedTabsProps = {
  items: readonly SegmentedLink[];
  /** Accessible name of the navigation landmark. */
  label: string;
  testId?: string;
};

/** Page-level sub-navigation drawn as segmented tabs; the current page gets aria-current. */
export function SegmentedTabs({ items, label, testId }: SegmentedTabsProps) {
  const pathname = usePathname();
  const track = useRef<HTMLElement>(null);
  useRevealSelected(track, '[aria-current="page"]', pathname);
  return (
    <nav ref={track} aria-label={label} className={TRACK} data-testid={testId}>
      {items.map(({ href, label: itemLabel, match = "exact", testId: itemTestId }) => {
        const active = isTabActive(pathname, href, match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={itemClasses(active)}
            data-testid={itemTestId}
          >
            <span className={LABEL}>{itemLabel}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export type SegmentedOption<T extends string> = { value: T; label: string; testId?: string };

export type SegmentedTabListProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
};

/** In-page switch (role="tablist"): arrow keys move between tabs, one tab stop. */
export function SegmentedTabList<T extends string>({
  options,
  value,
  onChange,
  label,
}: SegmentedTabListProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const track = useRef<HTMLDivElement>(null);
  useRevealSelected(track, '[aria-selected="true"]', value);
  const currentIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextTabIndex(currentIndex, event.key, options.length);
    if (next === null) return;
    event.preventDefault();
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div ref={track} role="tablist" aria-label={label} className={TRACK} onKeyDown={onKeyDown}>
      {options.map((option, index) => {
        const selected = index === currentIndex;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={itemClasses(selected)}
            onClick={() => onChange(option.value)}
            data-testid={option.testId}
          >
            <span className={LABEL}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
