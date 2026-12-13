import { describe, expect, it } from "vitest";

import {
  clearMergeFlash,
  MERGE_FLASH_MS,
  peekMergeFlash,
  setMergeFlash,
} from "@/components/people-places/merge-flash";

/** 017 ui-routes § Merge flow: « Fusion faite… » shows on the target's page, for a moment. */
describe("merge flash", () => {
  it("shows on the target's page only, until it expires or is cleared", () => {
    setMergeFlash("camille", "Fusion faite : tout est maintenant sur Camille.", 1_000);
    expect(peekMergeFlash("cam", 1_000)).toBeNull();
    expect(peekMergeFlash("camille", 1_500)).toBe(
      "Fusion faite : tout est maintenant sur Camille.",
    );
    expect(peekMergeFlash("camille", 1_000 + MERGE_FLASH_MS)).toBeNull();
    setMergeFlash("camille", "Fusion faite", 2_000);
    clearMergeFlash();
    expect(peekMergeFlash("camille", 2_000)).toBeNull();
  });
});
