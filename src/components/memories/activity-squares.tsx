"use client";

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import type { ActivitySquare, SquareShade } from "@/application/memories-growth/activity-squares";
import { Button } from "@/components/ui/Button";
import { t, tPlural } from "@/i18n";
import { formatWeekdayDateFr } from "@/i18n/format";
import {
  isHorizontalSlide,
  selectionInPeriod,
  squareAfterKey,
  squareAt,
  squareCell,
  squaresLayout,
  type Point,
  type SquaresSelection,
} from "./activity-squares-logic";

const SHADE_CLASS: Record<SquareShade, string> = {
  0: "bg-trait",
  1: "border border-carre-bord bg-carre-1",
  2: "border border-carre-bord bg-carre-2",
  3: "border border-carre-bord bg-carre-3",
  4: "border border-carre-bord bg-carre-4",
};
const SHADES: readonly SquareShade[] = [0, 1, 2, 3, 4];

/** Twelve weeks take at most 13 columns; more is the twelve months of a wide screen. */
const PHONE_COLUMNS = 13;

/** « samedi 19 décembre 2026 : 5 activités » */
function squareName({ day, count }: ActivitySquare): string {
  return t("memories.squares.day", {
    date: formatWeekdayDateFr(day),
    year: day.slice(0, 4),
    activities: tPlural("memories.squares.count", count),
  });
}

function dayOf(target: EventTarget): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest("[data-date]")?.getAttribute("data-date") ?? null;
}

const Square = memo(function Square({
  square: { day, count, shade },
  name,
  column,
  selected,
  tabStop,
}: {
  square: ActivitySquare;
  name: string;
  column: number;
  selected: boolean;
  tabStop: boolean;
}) {
  return (
    <div
      role="gridcell"
      aria-label={name}
      aria-colindex={column + 1}
      aria-selected={selected}
      tabIndex={tabStop ? 0 : -1}
      data-testid="timeline-square"
      data-date={day}
      data-count={count}
      data-shade={shade}
      style={{ gridColumnStart: column + 1 }}
      className={`aspect-square rounded-[22%] focus-visible:relative focus-visible:z-10 ${SHADE_CLASS[shade]} ${selected ? "ring-2 ring-encre" : ""}`}
    />
  );
});

function Legend({ className }: { className: string }) {
  return (
    <p
      className={`flex shrink-0 items-center gap-1.5 text-xs text-sourdine ${className}`}
      data-testid="timeline-squares-legend"
    >
      {t("memories.squares.less")}
      <span aria-hidden="true" className="flex gap-[4px]">
        {SHADES.map((shade) => (
          <span key={shade} className={`size-[12px] rounded-[22%] ${SHADE_CLASS[shade]}`} />
        ))}
      </span>
      {t("memories.squares.more")}
    </p>
  );
}

/**
 * The squares of the Fil de vie (027 US1): one per day, one colour, deeper with more activities.
 * The grid is one target: touching or clicking it selects the nearest day, a finger sliding
 * along the weeks changes it, a vertical slide scrolls the page. The selected day is named under
 * the grid, with « Voir ce jour ».
 */
export function ActivitySquares({
  squares,
  periodDay,
  periodKey,
  onOpenDay,
}: {
  squares: readonly ActivitySquare[];
  /** The day of a « Jour » period, selected when it is in the window. */
  periodDay: string | null;
  /** Tells one period from another: a new one drops the selected day. */
  periodKey?: string;
  onOpenDay(day: string): void;
}): ReactNode {
  const [held, setHeld] = useState<SquaresSelection>({ day: periodDay, periodDay, periodKey });
  const selection = selectionInPeriod(held, periodDay, periodKey);
  if (selection !== held) setHeld(selection);
  const setSelectedDay = (day: string) => setHeld({ day, periodDay, periodKey });

  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const touch = useRef<{ id: number; from: Point; sliding: boolean } | null>(null);
  const [scrolls, setScrolls] = useState(false);

  const layout = useMemo(() => squaresLayout(squares), [squares]);
  const names = useMemo(() => squares.map(squareName), [squares]);
  const wide = layout.columns > PHONE_COLUMNS;
  const today = squares.at(-1)?.day;
  const selected = squares.find(({ day }) => day === selection.day);
  const tabStop = selected?.day ?? today;

  // Where the twelve months don't fit, they scroll, and open on today.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let scrolled = false;
    const observer = new ResizeObserver(() => {
      const next = element.scrollWidth > element.clientWidth + 1;
      if (next && !scrolled) element.scrollLeft = element.scrollWidth;
      scrolled = next;
      setScrolls(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [layout.columns, today]);

  function selectAt(event: { clientX: number; clientY: number }) {
    const element = grid.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const index = squareAt(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { width: rect.width, height: rect.height, gap: parseFloat(getComputedStyle(element).rowGap) },
      layout,
    );
    const day = squares[index]!.day;
    setSelectedDay(day);
    return day;
  }

  function focusDay(day: string, options?: FocusOptions) {
    grid.current?.querySelector<HTMLElement>(`[data-date="${day}"]`)?.focus(options);
  }

  function onPointerDown(event: PointerEvent) {
    // Nothing is selected yet: this touch may be the start of a scroll.
    touch.current =
      event.pointerType === "mouse" || !event.isPrimary || scrolls
        ? null
        : {
            id: event.pointerId,
            from: { x: event.clientX, y: event.clientY },
            sliding: false,
          };
  }

  function onPointerMove(event: PointerEvent) {
    const current = touch.current;
    if (!current || current.id !== event.pointerId) return;
    current.sliding ||= isHorizontalSlide(current.from, { x: event.clientX, y: event.clientY });
    if (current.sliding) selectAt(event);
  }

  function onPointerEnd() {
    touch.current = null;
  }

  function onClick(event: MouseEvent) {
    // A screen reader's click may have no position: its target is the day.
    const named = event.detail === 0 ? dayOf(event.target) : null;
    if (named) setSelectedDay(named);
    const day = named ?? selectAt(event);
    if (day) focusDay(day, { preventScroll: true });
  }

  function onFocus(event: FocusEvent) {
    const day = dayOf(event.target);
    if (day) setSelectedDay(day);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const day = dayOf(event.target);
    const index = squares.findIndex((square) => square.day === day);
    if (!day || index < 0) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onOpenDay(day);
      return;
    }
    const next = squareAfterKey(index, event.key, layout.count);
    if (next === null) return;
    event.preventDefault();
    focusDay(squares[next]!.day);
  }

  const rows = Array.from({ length: 7 }, (_, row) =>
    squares.flatMap((square, index) => {
      const cell = squareCell(index, layout);
      return cell.row === row ? [{ square, name: names[index]!, column: cell.column }] : [];
    }),
  );

  return (
    <div className="@container flex flex-col gap-2">
      {/* The margin leaves room for the ring of a selected or focused square on the edge. */}
      <div ref={scroller} className="-m-1 overflow-x-auto overscroll-x-contain p-1">
        <div
          ref={grid}
          role="grid"
          aria-label={t(wide ? "memories.squares.labelYear" : "memories.squares.labelWeeks")}
          aria-colcount={layout.columns}
          data-testid="timeline-squares"
          className={`flex min-w-max cursor-pointer flex-col select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] ${wide ? "gap-[2px]" : "gap-[4px]"} ${scrolls ? "touch-manipulation" : "touch-pan-y touch-pinch-zoom"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClick={onClick}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
        >
          {rows.map((cells, row) => (
            <div
              key={row}
              role="row"
              className={`grid ${wide ? "gap-[2px]" : "gap-[4px]"}`}
              style={{
                gridTemplateColumns: `repeat(${layout.columns}, minmax(${wide ? "11px" : "0"}, 1fr))`,
              }}
            >
              {cells.map(({ square, name, column }) => (
                <Square
                  key={square.day}
                  square={square}
                  name={name}
                  column={column}
                  selected={square.day === selected?.day}
                  tabStop={square.day === tabStop}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      {/* The legend, then the selected day in its place (beside it on a wide screen): always as
          tall, so that nothing moves. Where large text leaves no room side by side, the button
          goes under the day and the place kept is taller: three lines of day, then the button. */}
      <div
        className="flex min-h-11 items-center gap-2 @max-[36rem]:justify-between @max-[16rem]:min-h-[6.125rem] @max-[16rem]:flex-col @max-[16rem]:items-start @max-[16rem]:gap-0"
        data-testid="timeline-squares-caption"
      >
        {selected ? (
          <>
            <p className="min-w-0 text-sm font-semibold @max-[16rem]:leading-tight">
              {formatWeekdayDateFr(selected.day)} ·{" "}
              <span className="whitespace-nowrap">
                {tPlural("memories.squares.count", selected.count)}
              </span>
            </p>
            <Button
              variant="quiet"
              size="sm"
              className="shrink-0 @max-[16rem]:-ml-3"
              onClick={() => onOpenDay(selected.day)}
              data-testid="timeline-squares-open"
            >
              {t("memories.squares.open")}
            </Button>
          </>
        ) : null}
        <Legend
          className={
            selected
              ? "ml-auto @max-[36rem]:hidden"
              : "ml-auto @max-[16rem]:my-auto @max-[16rem]:self-end"
          }
        />
      </div>
    </div>
  );
}
