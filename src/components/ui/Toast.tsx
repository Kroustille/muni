import type { ReactNode } from "react";

export type ToastProps = {
  message: string;
  action?: ReactNode;
};

export function Toast({ message, action }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(5rem+var(--nav-status)+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-card border border-trait bg-carte px-4 py-2 text-encre shadow-carte md:bottom-[calc(1.5rem+var(--action-bar))]"
    >
      <span>{message}</span>
      {action}
    </div>
  );
}
