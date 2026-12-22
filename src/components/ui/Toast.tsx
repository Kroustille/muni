import type { ReactNode } from "react";

export type ToastProps = {
  message: ReactNode;
  action?: ReactNode;
};

export function Toast({ message, action }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(5rem+var(--nav-status)+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-card border border-trait bg-carte px-4 py-2 text-encre shadow-carte md:bottom-[calc(1.5rem+var(--action-bar))]"
    >
      {/* The button goes under the message once 8 rem of text no longer fit beside it. */}
      <span className="min-w-0 grow basis-32">{message}</span>
      {action}
    </div>
  );
}
