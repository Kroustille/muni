import { expect, test, type Locator, type Page } from "@playwright/test";
import { addItem, openItem, signIn, t } from "./list-helpers";
import { deleteRow } from "./list-row-helpers";

/**
 * The sync status line (« Hors ligne », « Synchronisation… ») lives in the app's own chrome, the
 * mobile bottom bar or the desktop sidebar, so it never covers a screen's controls, even under
 * an iPhone status bar (59 px inset, simulated as in safe-area.spec). Routine syncs stay silent.
 */
// page.route must see the sync requests, which a service worker would answer itself.
test.use({ serviceWorkers: "block" });

const STATUS_BAR = 59;
const SYNC_ROUTES = "**/api/sync/**";
const VIEWPORTS = [
  { name: "phone", size: { width: 390, height: 844 } },
  { name: "desktop", size: { width: 1280, height: 800 } },
] as const;

type Box = { x: number; y: number; width: number; height: number };

async function simulateStatusBar(page: Page): Promise<void> {
  await page.addInitScript((css) => {
    const add = () => {
      const style = document.createElement("style");
      style.dataset.test = "safe-area";
      style.textContent = css;
      document.head.appendChild(style);
    };
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add, { once: true });
  }, `:root{--safe-top:${STATUS_BAR}px !important}`);
}

/** The line on screen: the bar's on a phone, the sidebar's on desktop (the other is hidden). */
const statusLine = (page: Page) => page.locator('[data-testid="sync-status"]:visible');

async function boxOf(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, "element has a layout box").not.toBeNull();
  return box!;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - 0.5 &&
    inner.y >= outer.y - 0.5 &&
    inner.x + inner.width <= outer.x + outer.width + 0.5 &&
    inner.y + inner.height <= outer.y + outer.height + 0.5
  );
}

/** The line shows `text`, sits in the bar or the sidebar, and covers none of `controls`. */
async function expectClear(page: Page, text: string, controls: Locator[]): Promise<void> {
  const line = statusLine(page);
  await expect(line).toHaveText(text);
  const lineBox = await boxOf(line);
  const desktop = (page.viewportSize()?.width ?? 0) >= 768;
  const chrome = desktop
    ? page.getByRole("complementary", { name: t("nav.sidebar") })
    : page.getByRole("navigation", { name: t("nav.bottom") });
  expect(inside(lineBox, await boxOf(chrome)), "the line belongs to the bar or the sidebar").toBe(
    true,
  );
  expect(lineBox.y).toBeGreaterThanOrEqual(STATUS_BAR);
  for (const control of controls) {
    expect(overlaps(lineBox, await boxOf(control)), `${control} stays uncovered`).toBe(false);
  }
}

const listActions = (page: Page) => [
  page.locator(
    "[data-testid=list-quick-add]:visible, [data-testid=list-quick-add-desktop]:visible",
  ),
  page.getByTestId("list-menu"),
];

/** On desktop the line shares the sidebar's foot with Réglages (amended ui-routes, 2026-12-10). */
const sidebarFoot = (page: Page, viewport: string) =>
  viewport === "desktop" ? [page.getByTestId("sidebar-settings")] : [];

/** Holds every sync request until `release()`: the run stays in « Synchronisation… ». */
async function holdSync(page: Page): Promise<() => void> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(SYNC_ROUTES, async (route) => {
    await released;
    await route.continue().catch(() => {});
  });
  return release;
}

for (const { name, size } of VIEWPORTS) {
  test(`« Hors ligne » leaves the detail and list controls uncovered (${name})`, async ({
    page,
    context,
  }) => {
    await simulateStatusBar(page);
    await page.setViewportSize(size);
    await signIn(page);
    await page.goto("/lists/books");
    await addItem(page, "book", "Les Années");

    await expect(statusLine(page)).toHaveAttribute("data-state", "idle");
    await context.setOffline(true);
    await expectClear(page, t("sync.offline"), [...listActions(page), ...sidebarFoot(page, name)]);

    await context.setOffline(false);
    await openItem(page, "Les Années");
    await context.setOffline(true);
    await expectClear(page, t("sync.offline"), [
      page.getByTestId("detail-edit"),
      page.getByTestId("detail-back"),
    ]);

    // Back online: the line goes (after its short minimum time on screen).
    await context.setOffline(false);
    await expect(statusLine(page)).toHaveAttribute("data-state", "idle", { timeout: 5_000 });
    await expect(statusLine(page)).toHaveText("");
  });

  test(`a slow sync shows « Synchronisation… » without covering anything (${name})`, async ({
    page,
  }) => {
    await simulateStatusBar(page);
    await page.setViewportSize(size);
    await signIn(page);
    await page.goto("/lists/books");
    await addItem(page, "book", "Veiller sur elle");

    // Every page load starts a sync run: held, it outlasts the delay.
    let release = await holdSync(page);
    await page.reload();
    await expectClear(page, t("sync.syncing"), listActions(page));
    release();
    await expect(statusLine(page)).toHaveAttribute("data-state", "idle", { timeout: 10_000 });

    await page.unroute(SYNC_ROUTES);
    await openItem(page, "Veiller sur elle");
    release = await holdSync(page);
    await page.reload();
    await expect(page.getByTestId("detail-edit")).toBeVisible();
    await expectClear(page, t("sync.syncing"), [
      page.getByTestId("detail-edit"),
      page.getByTestId("detail-back"),
    ]);
    release();
    await expect(statusLine(page)).toHaveAttribute("data-state", "idle", { timeout: 10_000 });
  });
}

test("the toasts above the bar clear the « Hors ligne » line", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/lists/books");
  await addItem(page, "book", "Les Années");
  await context.setOffline(true);
  await expect(statusLine(page)).toHaveText(t("sync.offline"));
  const line = await boxOf(statusLine(page));

  // The undo toast after a delete (offline too: the write stays on the device).
  await deleteRow(page, "Les Années");
  const toast = page.getByRole("status").filter({ hasText: t("item.deleted") });
  expect(overlaps(line, await boxOf(toast))).toBe(false);
});

test("a routine sync that ends quickly shows nothing", async ({ page }) => {
  // Every state the line ever takes on this page, from its first render.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __syncStatusSeen: string[] }).__syncStatusSeen = seen;
    const record = () => {
      for (const line of document.querySelectorAll('[data-testid="sync-status"]')) {
        const state = line.getAttribute("data-state");
        if (state && state !== "idle") seen.push(state);
      }
    };
    new MutationObserver(record).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });

  const started: number[] = [];
  const finished: number[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/sync/")) started.push(Date.now());
  });
  page.on("requestfinished", (request) => {
    if (request.url().includes("/api/sync/")) finished.push(Date.now());
  });

  await signIn(page);
  await page.goto("/lists/books");
  await addItem(page, "book", "La Place");
  await page.waitForLoadState("networkidle");

  // The run every page load starts, on a fresh document (so `seen` starts empty).
  started.length = 0;
  finished.length = 0;
  await page.reload();
  await expect(page.getByText("La Place").first()).toBeVisible();
  await expect.poll(() => finished.length, { timeout: 15_000 }).toBeGreaterThan(0);
  // Quiet for longer than the delay and the minimum time on screen: the run is over.
  await expect
    .poll(() => Date.now() - Math.max(...finished, ...started), { timeout: 20_000 })
    .toBeGreaterThan(3_000);

  const syncWindow = Math.max(...finished) - Math.min(...started);
  test.info().annotations.push({ type: "sync window", description: `${syncWindow} ms` });
  const seen = await page.evaluate(
    () => (window as unknown as { __syncStatusSeen: string[] }).__syncStatusSeen,
  );
  // Only a run that outlasts the delay may show; a quick one (the usual case) never does.
  if (syncWindow < 600) expect(seen).toEqual([]);
  else expect(seen.every((state) => state === "syncing")).toBe(true);
  await expect(statusLine(page)).toHaveAttribute("data-state", "idle");
});
