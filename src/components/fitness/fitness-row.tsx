"use client";

import { Ellipsis, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  clampSwipeOffset,
  isEdgeStart,
  swipeCommit,
  swipeIntent,
  type SwipeIntent,
} from "@/components/rows/swipe-gesture";
import { IconButton } from "@/components/ui/IconButton";
import { t } from "@/i18n";

type Gesture = { pointerId: number; x: number; y: number; startedAt: number; intent: SwipeIntent };

const COMMIT_ANIMATION_MS = 160;

/**
 * A séance or workout row (019 ui-routes): the title links to its page, a meta line under it,
 * an optional quiet action, and « ⋯ » for the other choices. Swipe left deletes (with undo, by
 * the caller); the « ⋯ » sheet offers the same delete without a gesture (WCAG 2.5.1).
 */
export function FitnessRow({
  href,
  title,
  meta,
  chip,
  action,
  menuLabel,
  onMenu,
  onSwipeDelete,
  testId,
  deleteTestId,
  menuTestId,
}: {
  href: string;
  title: string;
  meta?: ReactNode;
  chip?: ReactNode;
  action?: ReactNode;
  menuLabel: string;
  onMenu: () => void;
  onSwipeDelete: () => void | Promise<unknown>;
  testId: string;
  deleteTestId?: string;
  menuTestId?: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const available = { right: false, left: true };

  useEffect(() => () => clearTimeout(timer.current), []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.pointerType !== "mouse" && isEdgeStart(event.clientX, window.innerWidth)) return;
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      intent: "pending",
    };
    suppressClick.current = false;
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current === null || event.pointerId !== current.pointerId) return;
    const dx = event.clientX - current.x;
    if (current.intent === "pending") {
      current.intent = swipeIntent(dx, event.clientY - current.y);
      if (current.intent === "horizontal") {
        try {
          contentRef.current?.setPointerCapture(event.pointerId);
        } catch {
          // A synthetic pointer cannot be captured; the drag still works.
        }
        setDragging(true);
      }
    }
    if (current.intent === "horizontal") setOffset(clampSwipeOffset(dx, available));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (current === null || current.intent !== "horizontal") return;
    suppressClick.current = true;
    const width = contentRef.current?.offsetWidth ?? 0;
    const direction = swipeCommit({
      dx: event.clientX - current.x,
      width,
      durationMs: event.timeStamp - current.startedAt,
      available,
    });
    if (direction !== "left") {
      setOffset(0);
      return;
    }
    setOffset(-width);
    timer.current = setTimeout(() => {
      void Promise.resolve(onSwipeDelete()).finally(() => setOffset(0));
    }, COMMIT_ANIMATION_MS);
  };

  return (
    <li className="relative overflow-hidden border-b border-trait" data-testid={testId}>
      {offset < 0 ? (
        <div
          aria-hidden
          data-testid={deleteTestId}
          className="absolute inset-0 flex items-center justify-end bg-sourdine px-5 text-sm font-semibold text-carte"
        >
          <span className="inline-flex items-center gap-2">
            <Trash2 className="size-5" strokeWidth={1.75} />
            {t("action.delete")}
          </span>
        </div>
      ) : null}
      <div
        ref={contentRef}
        className={`relative flex min-h-16 touch-pan-y items-center gap-2 bg-brume py-2 select-none has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-plume has-[a:focus-visible]:ring-inset ${
          dragging ? "" : "transition-transform duration-150 ease-aube"
        }`}
        style={offset !== 0 ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          gesture.current = null;
          setDragging(false);
          setOffset(0);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div className="min-w-0 flex-1">
          <Link
            href={href}
            draggable={false}
            className="line-clamp-2 block text-[0.9375rem] leading-tight font-semibold break-words text-encre after:absolute after:inset-0 focus-visible:outline-none"
          >
            {title}
          </Link>
          {meta ? (
            <p className="mt-0.5 truncate text-[0.8125rem] leading-snug font-medium text-sourdine">
              {meta}
            </p>
          ) : null}
          {chip ? <div className="mt-1">{chip}</div> : null}
        </div>
        {action ? <div className="relative z-10 shrink-0">{action}</div> : null}
        <IconButton
          label={menuLabel}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          className="relative z-10"
          data-testid={menuTestId}
          onClick={onMenu}
        />
      </div>
    </li>
  );
}
