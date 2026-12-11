/** What became of a system share sheet: a dismissed one is not an error (018 ui-routes). */
export type ShareOutcome = "shared" | "dismissed" | "failed";

/** The browser's share sheet and clipboard (adapter `src/adapters/browser/link-sharer.ts`). */
export interface LinkSharer {
  /** A system share sheet exists (Web Share API). */
  canShare(): boolean;
  share(input: { title: string; url: string }): Promise<ShareOutcome>;
  /** True when the text reached the clipboard. */
  copy(text: string): Promise<boolean>;
}
