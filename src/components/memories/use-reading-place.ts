"use client";

import { useLayoutEffect, useMemo, type RefObject } from "react";

import type { LifeLedger } from "@/application/memories-growth/life-ledger";

/** Something on screen, and where it was. */
type Mark = { element: Element; top: number };

const mark = (element: Element): Mark => ({ element, top: element.getBoundingClientRect().top });

/** The day headings and lines on screen, below the month heading that sticks over them. */
function threadMarks(thread: Element): Mark[] {
  return [...thread.querySelectorAll("[data-month]")].flatMap((month) => {
    const { top, bottom } = month.getBoundingClientRect();
    if (bottom <= 0 || top >= window.innerHeight) return [];
    const covered = month.querySelector("h2")?.getBoundingClientRect().bottom ?? 0;
    return [...month.querySelectorAll("[data-date] > h3, [data-date] > ul > li")]
      .filter((element) => element.getBoundingClientRect().bottom > covered)
      .map(mark)
      .filter((line) => line.top < window.innerHeight);
  });
}

/** What the owner is reading, from the top of the screen; nothing when the thread isn't on it. */
function readingPlace(thread: HTMLElement | null): Mark[] {
  if (thread === null) return [];
  const { top } = thread.getBoundingClientRect();
  if (top >= window.innerHeight) return [];
  if (top <= 0) return threadMarks(thread);
  // The thread's start is on screen: what stands above it is the place to keep.
  const siblings = [...(thread.parentElement?.children ?? [])];
  return siblings
    .slice(0, siblings.indexOf(thread))
    .filter((element) => element.getBoundingClientRect().bottom > 0)
    .map(mark);
}

/**
 * Keeps what is on screen where it is when `change` brings lines above it, whatever the browser:
 * Safari has no scroll anchoring, and the thread turns Chrome's off (`overflow-anchor: none`) so
 * that the scroll isn't corrected twice. The place is read while rendering: the page still shows
 * what it did before the change.
 */
export function useKeptPlace(thread: RefObject<HTMLElement | null>, change: unknown): void {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again at each change only
  const place = useMemo(() => readingPlace(thread.current), [thread, change]);

  useLayoutEffect(() => {
    const kept = place.find(({ element }) => element.isConnected);
    if (kept === undefined) return;
    // Whole pixels: Safari drops the rest, and the page would creep from one sync to the next.
    const moved = Math.round(kept.element.getBoundingClientRect().top - kept.top);
    if (moved !== 0) window.scrollBy({ top: moved, behavior: "instant" });
  }, [place]);
}

/**
 * A sync or midnight never moves what the owner is reading in the thread (027). `container` is
 * the element around <TimelineThread>, next to the sections above it. Call it in the component
 * that builds the thread from `ledger`, so that both change in the same commit. A change of
 * period or filter keeps the ledger, so it moves the page as usual.
 */
export function useReadingPlace(
  container: RefObject<HTMLElement | null>,
  ledger: LifeLedger | undefined,
): void {
  useKeptPlace(container, ledger);
}
