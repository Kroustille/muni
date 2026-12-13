"use client";

import { X } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { IconButton } from "@/components/ui/IconButton";
import { focusableWithin, nextFocusIndex } from "@/components/ui/focus-trap";
import {
  releaseVelocity,
  sheetDragOffset,
  shouldDismissSheet,
  type DragSample,
} from "@/components/ui/sheet-drag";
import { revealDelta } from "@/components/ui/sheet-reveal";
import { isTopSheet, openSheetCount, popSheet, pushSheet } from "@/components/ui/sheet-stack";
import { t } from "@/i18n";

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Sticky actions under the scrolling body (kept above the home indicator). */
  footer?: ReactNode;
  /** Element to focus when the sheet opens; defaults to the first focusable element of the body. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  testId?: string;
};

/**
 * Modal sheet on the native `<dialog>` opened with `showModal()` (016 R5): the browser puts it in
 * the top layer and makes the page behind it inert. Slides up from the bottom on phones (the grab
 * handle drags it away), centred dialog from `md`; fades only with reduced motion. Focus goes to
 * the first field, stays inside, returns to the opener; Escape, the backdrop and the 44px close
 * button close it. Sheets can stack; only the top-most one handles the keyboard.
 */
export function Sheet(props: SheetProps) {
  if (!props.open) return null;
  return <SheetPanel {...props} />;
}

let savedBodyOverflow: string | null = null;

function lockBodyScroll(): void {
  if (savedBodyOverflow !== null) return;
  savedBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
}

function unlockBodyScroll(): void {
  if (savedBodyOverflow === null) return;
  document.body.style.overflow = savedBodyOverflow;
  savedBodyOverflow = null;
}

/** Phones only: from `md` the sheet is a centred dialog without a handle. */
const DESKTOP_QUERY = "(min-width: 48rem)";
/** Controls inside the grab zone keep their own taps. */
const INTERACTIVE = "button, a, input, select, textarea, [role='button']";
/** Slide-out after a dismissing drag, then the sheet closes (instant under reduced motion). */
const DRAG_EXIT_MS = 150;

function showDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) return;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

type Drag = { pointerId: number; startY: number; samples: DragSample[] };

function SheetPanel({ onClose, title, children, footer, initialFocusRef, testId }: SheetProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pointerDownOnBackdrop = useRef(false);
  const drag = useRef<Drag | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Layout effect: the dialog is modal before the first paint, so nothing flashes behind it.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pushSheet(id);
    lockBodyScroll();
    showDialog(dialog);

    const body = bodyRef.current;
    const initial =
      initialFocusRef?.current ?? (body ? focusableWithin(body)[0] : undefined) ?? panelRef.current;
    initial?.focus({ preventScroll: true });

    // Escape fires `cancel` on the top-most modal dialog: the parent decides, through onClose.
    const onCancel = (event: Event) => {
      event.preventDefault();
      if (isTopSheet(id)) onCloseRef.current();
    };
    // Without a recent user activation the browser may close the dialog anyway; while React
    // still renders it, it comes back as a modal (the parent may have kept it open).
    const onNativeClose = () => {
      requestAnimationFrame(() => {
        if (dialog.isConnected && !dialog.open) showDialog(dialog);
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !isTopSheet(id)) return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = focusableWithin(panel);
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(items.length, current, event.shiftKey);
      if (next === null) return;
      event.preventDefault();
      (next === -1 ? panel : items[next])?.focus();
    };

    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onNativeClose);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onNativeClose);
      document.removeEventListener("keydown", onKeyDown);
      // The page behind stays inert while the dialog is modal: close it before giving focus back.
      if (dialog.open) dialog.close();
      popSheet(id);
      if (openSheetCount() === 0) unlockBodyScroll();
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
    // Runs once per opening; initialFocusRef is read at open time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The on-screen keyboard shrinks the sheet (max-h-sheet): keep the focused field in view.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !body.contains(active)) return;
      const delta = revealDelta(body.getBoundingClientRect(), active.getBoundingClientRect());
      if (delta !== 0) body.scrollTop += delta;
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  const movePanel = (offset: number, animated: boolean) => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transition = animated
      ? "transform var(--motion-duration-normal) var(--motion-ease-out)"
      : "none";
    panel.style.transform = offset === 0 ? "" : `translateY(${offset}px)`;
  };

  const onGrabStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    if ((event.target as Element).closest(INTERACTIVE)) return;
    if (window.matchMedia(DESKTOP_QUERY).matches) return;
    event.preventDefault(); // a mouse drag must not start a text selection
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      samples: [{ y: event.clientY, time: event.timeStamp }],
    };
  };

  const onGrabMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.samples = [...current.samples.slice(-5), { y: event.clientY, time: event.timeStamp }];
    movePanel(sheetDragOffset(event.clientY - current.startY), false);
  };

  const onGrabEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    const dy = event.clientY - current.startY;
    const height = panelRef.current?.getBoundingClientRect().height ?? 0;
    const velocity = releaseVelocity([
      ...current.samples,
      { y: event.clientY, time: event.timeStamp },
    ]);
    if (event.type === "pointerup" && shouldDismissSheet({ dy, height, velocity })) {
      movePanel(height, true);
      window.setTimeout(() => onCloseRef.current(), DRAG_EXIT_MS);
      return;
    }
    movePanel(0, true);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Full-screen, transparent to the browser: the dialog itself is the dimmed backdrop, so a
      // tap outside the panel lands on it. Phones: the panel rides above the on-screen keyboard
      // (--keyboard-inset, see globals.css).
      className="sheet-overlay fixed inset-0 z-40 m-0 size-full max-h-none max-w-none items-end justify-center overflow-hidden border-0 bg-[var(--voile)] p-0 pb-(--keyboard-inset) text-encre transition-[padding] duration-(--motion-duration-normal) ease-aube open:flex backdrop:bg-transparent md:items-center md:p-4"
      onPointerDown={(event) => {
        pointerDownOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pointerDownOnBackdrop.current && event.target === event.currentTarget) onClose();
        pointerDownOnBackdrop.current = false;
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-testid={testId}
        className="sheet-panel flex max-h-sheet w-full flex-col rounded-t-sheet border-t border-trait bg-carte text-encre shadow-carte outline-none md:max-h-[min(90dvh,46rem)] md:max-w-lg md:rounded-sheet md:border"
      >
        {/* Grab zone (phones): the handle and the title row drag the sheet down to close it. */}
        <div
          data-testid="sheet-grab"
          className="touch-none select-none md:touch-auto md:select-auto"
          onPointerDown={onGrabStart}
          onPointerMove={onGrabMove}
          onPointerUp={onGrabEnd}
          onPointerCancel={onGrabEnd}
        >
          <div className="flex justify-center pt-2 md:hidden" aria-hidden>
            <span className="h-1 w-9 rounded-full bg-controle" />
          </div>
          <div className="flex items-center justify-between gap-2 pr-2 pl-4 md:pt-2">
            <h2 id={titleId} className="min-w-0 text-lg">
              {title}
            </h2>
            <IconButton
              label={t("action.close")}
              icon={<X className="size-5" strokeWidth={2} />}
              onClick={onClose}
            />
          </div>
        </div>
        <div
          ref={bodyRef}
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 ${
            footer ? "pb-3" : "pb-[max(1rem,var(--safe-bottom-uncovered))]"
          }`}
        >
          {children}
        </div>
        {footer ? (
          <div className="border-t border-trait px-4 pt-3 pb-[max(0.75rem,var(--safe-bottom-uncovered))]">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
