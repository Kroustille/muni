import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./list-helpers";
import {
  holdRequests,
  pathStartsWith,
  recordRequests,
  type RecordedRequest,
  type RequestRecorder,
} from "./slow-network-helpers";

/**
 * 023 SC-002: with nothing to send, one sync run ends in under 1.5 s when every request takes
 * 400 ms more, and in under 0.8 s at 150 ms. Baseline (2026-12-17, groups one after another):
 * 4.6 s and 2.8 s. A run is timed from its first sync request to the end of its last one.
 */

// context.route must see every sync request; a service worker would make each one twice.
test.use({ serviceWorkers: "block" });

const GROUPS = 11;
const RUNS = 3;
const BUDGETS = [
  { delayMs: 400, budgetMs: 1_500 },
  { delayMs: 150, budgetMs: 800 },
];

const statusLine = (page: Page) => page.locator('[data-testid="sync-status"]:visible');

/** The pulls recorded so far that ended, one per group (a fresh account fits in one page). */
const endedPulls = (recorder: RequestRecorder): RecordedRequest[] =>
  recorder.entries().filter((entry) => entry.path.endsWith("/pull") && entry.end !== undefined);

for (const { delayMs, budgetMs } of BUDGETS) {
  test(
    `a sync run with ${delayMs} ms per request ends in under ${budgetMs} ms (SC-002)`,
    { tag: "@perf" },
    async ({ page, context, baseURL }) => {
      await signIn(page);
      await expect(statusLine(page)).toHaveAttribute("data-state", "idle");
      await page.waitForLoadState("networkidle");

      // Every API request waits, the session check included; only the sync run is timed.
      const held = await holdRequests(context, {
        match: pathStartsWith(baseURL!, "/api/"),
        delayMs,
      });
      const recorder = recordRequests(context, pathStartsWith(baseURL!, "/api/sync/"));
      const windows: number[] = [];
      try {
        for (let run = 0; run < RUNS; run++) {
          recorder.mark();
          await page.reload();
          await expect.poll(() => endedPulls(recorder).length, { timeout: 15_000 }).toBe(GROUPS);
          const entries = recorder.entries();
          expect(entries.filter((entry) => entry.method === "POST")).toEqual([]);
          const start = Math.min(...entries.map((entry) => entry.start));
          const end = Math.max(...entries.map((entry) => entry.end ?? Infinity));
          windows.push(end - start);
        }
      } finally {
        recorder.stop();
        await held.release();
      }

      const median = [...windows].sort((a, b) => a - b)[Math.floor(RUNS / 2)]!;
      test.info().annotations.push({
        type: "sync run",
        description: `${delayMs} ms per request: ${windows.join(", ")} ms (median ${median} ms)`,
      });
      expect(median).toBeLessThan(budgetMs);
    },
  );
}
