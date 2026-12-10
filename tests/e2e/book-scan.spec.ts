import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { addNoise, renderBookScene, toY4m } from "../helpers/barcode-scene";
import { quickAdd, signIn, t } from "./list-helpers";

const ISBN = "9782246831761";

/**
 * Chromium's fake camera plays this 1920×1080 video: a book's back cover with the ISBN
 * barcode in the middle at 2.7 px per bar module. That is a book ~20 cm from a phone at
 * 1080p; scaled down to the 640×480 the scanner used to get, it would be under one pixel
 * per module and unreadable.
 */
function fakeCameraVideo(): string {
  const dir = join(tmpdir(), "muni-e2e-fake-camera");
  const file = join(dir, `book-${ISBN}-1080p-v1.y4m`);
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    const frame = addNoise(
      renderBookScene({ width: 1920, height: 1080, isbn: ISBN, modulePx: 2.7 }),
      3,
    );
    // Parallel workers may race: write aside, then rename atomically.
    const partial = `${file}.${process.pid}.part`;
    writeFileSync(partial, toY4m(frame));
    renameSync(partial, file);
  }
  return file;
}

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${fakeCameraVideo()}`,
    ],
  },
});

const JACARANDA = {
  isbn: ISBN,
  title: "Jacaranda",
  author: "Gaël Faye",
  publicationYear: 2024,
  publisher: "Grasset",
};

async function mockBookLookup(page: Page): Promise<void> {
  await page.route("**/api/books/lookup*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...JACARANDA, pageCount: 288, workId: "OL123W" }),
    }),
  );
  await page.route("**/api/books/search*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: [JACARANDA] }),
    }),
  );
}

/** Keeps every camera stream the page opens, to check that each one is stopped. */
async function recordCameraStreams(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    const requests: MediaStreamConstraints[] = [];
    const settings: MediaTrackSettings[] = [];
    Object.assign(window, {
      __muniStreams: streams,
      __muniRequests: requests,
      __muniSettings: settings,
    });
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      requests.push(structuredClone(constraints ?? {}));
      const stream = await original(constraints);
      streams.push(stream);
      settings.push(stream.getVideoTracks()[0]?.getSettings() ?? {});
      return stream;
    };
  });
}

/** A camera that sees no barcode (a blank canvas), so the sheet stays open; streams recorded. */
async function useBlankCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    (window as unknown as { __muniStreams: MediaStream[] }).__muniStreams = streams;
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480 });
      canvas.getContext("2d")?.fillRect(0, 0, 640, 480);
      const stream = canvas.captureStream(5);
      streams.push(stream);
      return stream;
    };
  });
}

function liveCameraTracks(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __muniStreams: MediaStream[] }).__muniStreams
        .flatMap((stream) => stream.getTracks())
        .filter((track) => track.readyState === "live").length,
  );
}

async function openScanner(page: Page) {
  await signIn(page);
  await page.goto("/lists/books");
  await page.getByTestId("nav-quick-add").click();
  await quickAdd
    .sheet(page)
    .getByRole("button", { name: t("quickAdd.scan") })
    .click();
  const sheet = page.getByRole("dialog", { name: t("books.scan.title") });
  await expect(sheet).toBeVisible();
  return sheet;
}

test.describe("book barcode scan (camera)", () => {
  test("a book held in front of the camera fills the field and is looked up", async ({ page }) => {
    await mockBookLookup(page);
    await recordCameraStreams(page);
    const lookup = page.waitForRequest((request) =>
      request.url().includes(`/api/books/lookup?isbn=${ISBN}`),
    );
    const sheet = await openScanner(page);
    await expect(sheet.getByTestId("scan-guide")).toBeAttached();

    // Found: the sheet confirms, closes and hands the ISBN to the quick-add field.
    await expect(sheet).toHaveCount(0, { timeout: 20_000 });
    await expect(quickAdd.input(page)).toHaveValue(ISBN);
    await lookup;
    await expect(quickAdd.catalogRows(page, "book").first()).toContainText("Jacaranda");

    // The page asked for the 1080p back camera and got it; every track is stopped (the
    // camera light is off).
    const camera = await page.evaluate(() => {
      const { __muniRequests: requests, __muniSettings: settings } = window as unknown as {
        __muniRequests: MediaStreamConstraints[];
        __muniSettings: MediaTrackSettings[];
      };
      return { video: requests[0]?.video, width: settings[0]?.width, height: settings[0]?.height };
    });
    expect(camera).toEqual({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
      width: 1920,
      height: 1080,
    });
    expect(await liveCameraTracks(page)).toBe(0);
  });

  test("closing the sheet or leaving the app stops the camera", async ({ page }) => {
    await useBlankCamera(page);
    const sheet = await openScanner(page);
    await expect.poll(() => liveCameraTracks(page)).toBeGreaterThan(0);

    // The app goes to the background: the camera stops, and comes back with the page.
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => liveCameraTracks(page)).toBe(0);

    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => liveCameraTracks(page)).toBeGreaterThan(0);

    await sheet.getByRole("button", { name: t("action.close") }).click();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => liveCameraTracks(page)).toBe(0);
  });
});

test.describe("book barcode scan (manual ISBN)", () => {
  test("« Saisir l'ISBN » checks the number, then looks the book up", async ({ page }) => {
    await mockBookLookup(page);
    await useBlankCamera(page);
    const sheet = await openScanner(page);
    await sheet.getByRole("button", { name: t("books.scan.manual") }).click();
    await expect.poll(() => liveCameraTracks(page)).toBe(0);

    const field = sheet.getByLabel(t("field.isbn"), { exact: true });
    await expect(field).toBeFocused();
    await field.fill("978-2-246-83176-2");
    await sheet.getByRole("button", { name: t("books.lookup.search") }).click();
    await expect(sheet.getByRole("alert")).toHaveText(t("books.scan.manualInvalid"));

    await field.fill("978-2-246-83176-1");
    await field.press("Enter");
    await expect(sheet).toHaveCount(0);
    await expect(quickAdd.input(page)).toHaveValue(ISBN);
    await expect(quickAdd.catalogRows(page, "book").first()).toContainText("Jacaranda");
  });
});
