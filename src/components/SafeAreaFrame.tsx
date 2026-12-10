import type { ReactNode } from "react";

/**
 * Frame for the screens outside the app shell (sign-in, magic-link landing): in the standalone
 * PWA it keeps them below the status bar. The screen's own full-height `<main>` is shortened by
 * the inset, so the page never scrolls just because of it.
 */
export function SafeAreaFrame({ children }: { children: ReactNode }) {
  return <div className="pt-safe [&>main]:min-h-safe-dvh">{children}</div>;
}
