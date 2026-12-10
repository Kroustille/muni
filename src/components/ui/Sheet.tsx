"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { focusableWithin, nextFocusIndex } from "@/components/ui/focus-trap";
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
 * Modal sheet: slides up from the bottom on phones, centred dialog from `md`. Traps focus,
 * restores it on close, closes on Escape / backdrop / the 44px close button. Sheets can stack;
 * only the top-most one handles the keyboard.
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

function SheetPanel({ onClose, title, children, footer, initialFocusRef, testId }: SheetProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pointerDownOnBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pushSheet(id);
    lockBodyScroll();

    const body = bodyRef.current;
    const initial =
      initialFocusRef?.current ?? (body ? focusableWithin(body)[0] : undefined) ?? panelRef.current;
    initial?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopSheet(id)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = focusableWithin(panel);
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(items.length, current, event.shiftKey);
      if (next === null) return;
      event.preventDefault();
      (next === -1 ? panel : items[next])?.focus();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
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

  return (
    <div
      // Phones: the panel rides above the on-screen keyboard (--keyboard-inset, see globals.css).
      className="sheet-overlay fixed inset-0 z-40 flex items-end justify-center bg-[var(--voile)] pb-(--keyboard-inset) transition-[padding] duration-(--motion-duration-normal) ease-aube md:items-center md:p-4"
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        className="sheet-panel flex max-h-sheet w-full flex-col rounded-t-sheet border-t border-trait bg-carte text-encre shadow-carte outline-none md:max-h-[min(90dvh,46rem)] md:max-w-lg md:rounded-sheet md:border"
      >
        <div className="flex justify-center pt-2 md:hidden" aria-hidden>
          <span className="h-1 w-9 rounded-full bg-trait" />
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
    </div>
  );
}
