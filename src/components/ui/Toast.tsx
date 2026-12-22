import type { HTMLAttributes, ReactNode } from "react";

export type ToastProps = {
  /** Null: nothing to say. The region stays mounted, so the next message is announced. */
  message: ReactNode;
  action?: ReactNode;
  /** Handlers and `data-*` of the toast (e.g. a pause while the pointer is on it). */
  region?: HTMLAttributes<HTMLDivElement> & { [data: `data-${string}`]: string | undefined };
  testId?: string;
};

export function Toast({ message, action, region, testId }: ToastProps) {
  return (
    // Above the keyboard too, where it covers the bottom bar's room (--keyboard-inset, globals.css).
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[max(5rem+var(--nav-status)+env(safe-area-inset-bottom),var(--keyboard-inset)+1rem)] z-50 mx-auto max-w-md md:bottom-[max(1.5rem+var(--action-bar),var(--keyboard-inset)+1rem)]"
      {...region}
    >
      {message === null ? null : (
        <div
          data-testid={testId}
          className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-card border border-trait bg-carte px-4 py-2 text-encre shadow-carte"
        >
          {/* The button goes under the message once 8 rem of text no longer fit beside it. */}
          <span className="min-w-0 grow basis-32">{message}</span>
          {action}
        </div>
      )}
    </div>
  );
}
