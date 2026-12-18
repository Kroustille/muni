"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { IconButton } from "@/components/ui/IconButton";
import {
  LONG_PRESS_MS,
  cancelsLongPress,
  clampSwipeOffset,
  isEdgeStart,
  swipeCommit,
  swipeIntent,
  type SwipeIntent,
} from "@/components/rows/swipe-gesture";
import { t } from "@/i18n";

export type RowSwipeAction = {
  label: string;
  icon: ReactNode;
  /** A returned promise keeps the row slid out until it settles (the change is saved). */
  onCommit: () => void | Promise<unknown>;
};

export type RowSelection = { selected: boolean; onToggle: () => void };

/** What a list does with a row; shared by every typed row. */
export type RowBehavior = {
  /** Desktop split view: a plain click opens the detail panel instead of navigating. */
  onOpen?: (id: string) => void;
  /** Row currently shown in the desktop detail panel. */
  highlighted?: boolean;
  /** Bulk selection (007): the whole row toggles a checkbox. */
  selection?: RowSelection | null;
  /** Swipe right: next status (plume reveal). */
  swipeRight?: RowSwipeAction | null;
  /** Swipe left: delete (sourdine reveal). */
  swipeLeft?: RowSwipeAction | null;
  /** Action sheet: long-press, context-menu key and the focus-revealed « Actions » button. */
  onActions?: () => void;
  /** `div` when the row sits inside a grouped list item (book editions). */
  as?: "li" | "div";
};

export type ListRowProps = RowBehavior & {
  itemId: string;
  /** Where the row links; `/items/{itemId}` by default (020: `/projects/{id}`). */
  href?: string;
  /** `list-row` by default (020: `project-row`). */
  testId?: string;
  title: string;
  /** The link's accessible name when it says more than the title (025: the quantity). */
  linkLabel?: string;
  titleClassName?: string;
  meta?: ReactNode;
  /** Cover `s`, icon tile or (courses) the check box. Must stay above the row link (`z-10`). */
  leading: ReactNode;
  /** At most one indicator (progress, next episode, « Prêté », stars). */
  trailing?: ReactNode;
};

type Gesture = {
  pointerId: number;
  x: number;
  y: number;
  startedAt: number;
  intent: SwipeIntent;
  /** Touch started in the OS back-gesture zone: never swipe. */
  edge: boolean;
};

const COMMIT_ANIMATION_MS = 160;

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

/**
 * Compact list row (016 FR-028/FR-029, design spec § 8): ≤ 64 px, leading cover, title on two
 * lines at most, one meta line, one trailing indicator, no buttons. The whole row links to the
 * item. Swipe right / left run the two actions (with Pointer Events, no dependency); long-press,
 * the context-menu key and a focus- or hover-revealed « Actions » button open the same choices.
 */
export function ListRow({
  itemId,
  href,
  testId = "list-row",
  title,
  linkLabel,
  titleClassName = "",
  meta,
  leading,
  trailing,
  onOpen,
  highlighted = false,
  selection = null,
  swipeRight = null,
  swipeLeft = null,
  onActions,
  as: Element = "li",
}: ListRowProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const available = { right: swipeRight !== null, left: swipeLeft !== null };

  useEffect(
    () => () => {
      clearTimeout(longPress.current);
      clearTimeout(commitTimer.current);
    },
    [],
  );

  const clearLongPress = () => {
    clearTimeout(longPress.current);
    longPress.current = undefined;
  };

  const resetGesture = () => {
    clearLongPress();
    gesture.current = null;
    setDragging(false);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      intent: "pending",
      edge: event.pointerType !== "mouse" && isEdgeStart(event.clientX, window.innerWidth),
    };
    suppressClick.current = false;
    if (onActions) {
      clearLongPress();
      longPress.current = setTimeout(() => {
        longPress.current = undefined;
        gesture.current = null;
        suppressClick.current = true;
        setDragging(false);
        setOffset(0);
        onActions();
      }, LONG_PRESS_MS);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current === null || event.pointerId !== current.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (cancelsLongPress(dx, dy)) clearLongPress();
    if (current.intent === "pending") {
      const intent = swipeIntent(dx, dy);
      if (intent === "pending") return;
      const canSwipe = !current.edge && (available.right || available.left);
      current.intent = intent === "horizontal" && canSwipe ? "horizontal" : "vertical";
      if (current.intent === "horizontal") {
        try {
          contentRef.current?.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic or already-released pointers cannot be captured; dragging still works.
        }
        setDragging(true);
      }
    }
    if (current.intent === "horizontal") setOffset(clampSwipeOffset(dx, available));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    resetGesture();
    if (current === null || current.intent !== "horizontal") return;
    // A drag never ends in a click on the row link.
    suppressClick.current = true;
    const width = contentRef.current?.offsetWidth ?? 0;
    const direction = swipeCommit({
      dx: event.clientX - current.x,
      width,
      durationMs: event.timeStamp - current.startedAt,
      available,
    });
    if (direction === null) {
      setOffset(0);
      return;
    }
    const action = direction === "right" ? swipeRight : swipeLeft;
    setOffset(direction === "right" ? width : -width);
    commitTimer.current = setTimeout(() => {
      // A saved change: the row stays slid out until it is written, never back for a moment.
      void Promise.resolve(action?.onCommit()).finally(() => setOffset(0));
    }, COMMIT_ANIMATION_MS);
  };

  const onPointerCancel = () => {
    resetGesture();
    setOffset(0);
  };

  const onClickCapture = (event: MouseEvent) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const contentTone = highlighted || selection?.selected ? "bg-plume-pale" : "bg-brume";
  const titleClasses = `line-clamp-2 text-[0.9375rem] leading-tight font-semibold text-encre break-words ${titleClassName}`;
  const metaLine = meta ? (
    <p className="truncate text-[0.8125rem] leading-snug font-medium text-sourdine">{meta}</p>
  ) : null;

  if (selection) {
    return (
      <Element className="border-b border-trait" data-testid={testId} data-item-id={itemId}>
        <label
          className={`flex min-h-14 cursor-pointer items-center gap-3 py-1 pr-1 ${contentTone}`}
        >
          <input
            type="checkbox"
            className="size-5 shrink-0"
            checked={selection.selected}
            onChange={selection.onToggle}
            aria-label={title}
          />
          {leading}
          <span className="min-w-0 flex-1">
            <span className={titleClasses}>{title}</span>
            {metaLine}
          </span>
          {trailing ? <span className="shrink-0">{trailing}</span> : null}
        </label>
      </Element>
    );
  }

  const revealRight = offset > 0 && swipeRight;
  const revealLeft = offset < 0 && swipeLeft;

  return (
    <Element
      className="group relative overflow-hidden border-b border-trait"
      data-testid={testId}
      data-item-id={itemId}
    >
      {revealRight || revealLeft ? (
        <div
          aria-hidden
          className={`absolute inset-0 flex items-center px-5 text-sm font-semibold text-carte ${
            revealRight ? "justify-start bg-plume" : "justify-end bg-sourdine"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {(revealRight ? swipeRight : swipeLeft)?.icon}
            {(revealRight ? swipeRight : swipeLeft)?.label}
          </span>
        </div>
      ) : null}
      <div
        ref={contentRef}
        className={`relative flex min-h-14 touch-pan-y items-center gap-3 py-1 pr-1 select-none [-webkit-touch-callout:none] has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-plume has-[a:focus-visible]:ring-inset ${contentTone} ${
          dragging ? "" : "transition-transform duration-150 ease-aube"
        }`}
        style={offset !== 0 ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClickCapture={onClickCapture}
        onContextMenu={(event) => {
          if (!onActions) return;
          event.preventDefault();
          clearLongPress();
          onActions();
        }}
      >
        {leading}
        <div className="min-w-0 flex-1">
          <Link
            href={href ?? `/items/${itemId}`}
            draggable={false}
            aria-label={linkLabel}
            className={`${titleClasses} block after:absolute after:inset-0 focus-visible:outline-none`}
            onClick={
              onOpen
                ? (event) => {
                    if (isModifiedClick(event)) return;
                    event.preventDefault();
                    onOpen(itemId);
                  }
                : undefined
            }
          >
            {title}
          </Link>
          {metaLine}
        </div>
        {trailing ? <div className="shrink-0">{trailing}</div> : null}
        {onActions ? (
          <IconButton
            label={t("list.row.actionsFor", { title })}
            icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
            data-testid="list-row-actions"
            className="pointer-events-none absolute top-1/2 right-0 z-20 -translate-y-1/2 bg-brume opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 group-has-[a:focus-visible]:pointer-events-auto group-has-[a:focus-visible]:opacity-100"
            onClick={onActions}
          />
        ) : null}
      </div>
    </Element>
  );
}
