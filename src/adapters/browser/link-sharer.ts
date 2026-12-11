import type { LinkSharer } from "@/application/ports/link-sharer";

type ShareNavigator = {
  share?: (data: { title?: string; url?: string }) => Promise<void>;
  clipboard?: { writeText(text: string): Promise<void> };
};

/**
 * Web Share API when the browser has one, Clipboard API otherwise. Closing the share sheet
 * rejects with `AbortError`: that is a choice, not a failure.
 */
export function createBrowserLinkSharer(
  navigatorLike: ShareNavigator | undefined = typeof navigator === "undefined"
    ? undefined
    : navigator,
): LinkSharer {
  return {
    canShare: () => typeof navigatorLike?.share === "function",

    async share({ title, url }) {
      if (typeof navigatorLike?.share !== "function") return "failed";
      try {
        await navigatorLike.share({ title, url });
        return "shared";
      } catch (error) {
        return error instanceof Error && error.name === "AbortError" ? "dismissed" : "failed";
      }
    },

    async copy(text) {
      try {
        if (navigatorLike?.clipboard === undefined) return false;
        await navigatorLike.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
  };
}
