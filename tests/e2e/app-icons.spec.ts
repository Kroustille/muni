import { expect, test } from "@playwright/test";

import { decodePng, isOpaque, isPng, pngSize, readIco } from "../helpers/png";
import { t } from "./list-helpers";

/** Icons that keep their URL whatever the design: iOS, browsers and the sign-in mail ask for them. */
const PNG_ICONS = [
  { path: "/apple-touch-icon.png", size: 180 },
  { path: "/icons/icon-192.png", size: 192 },
  { path: "/icons/icon-512.png", size: 512 },
  { path: "/icons/icon-maskable-512.png", size: 512 },
];

test("serves the favicons, the iPhone icon and the manifest icons", async ({ request }) => {
  for (const { path, size } of PNG_ICONS) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toBe("image/png");
    expect(pngSize(await response.body()), path).toEqual({ width: size, height: size });
  }
  // iOS paints transparent pixels black: the home-screen icon is an opaque square.
  const apple = await request.get("/apple-touch-icon.png");
  expect(isOpaque(decodePng(await apple.body()))).toBe(true);

  const ico = await request.get("/favicon.ico");
  expect(ico.status()).toBe(200);
  expect(ico.headers()["content-type"]).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)$/);
  const images = readIco(await ico.body());
  expect(images.map(({ size }) => size)).toEqual([16, 32, 48]);
  expect(images.every(({ image }) => isPng(image))).toBe(true);

  const svg = await request.get("/icon.svg");
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toMatch(/^image\/svg\+xml/);
});

test("every manifest icon is served with its declared type and size", async ({ request }) => {
  const manifest = (await (await request.get("/manifest.webmanifest")).json()) as {
    icons: { src: string; sizes: string; type: string; purpose: string }[];
  };
  expect(manifest.icons.map(({ purpose }) => purpose)).toEqual(["any", "any", "any", "maskable"]);
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.status(), icon.src).toBe(200);
    expect(response.headers()["content-type"], icon.src).toContain(icon.type);
    if (icon.type === "image/png") {
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngSize(await response.body()), icon.src).toEqual({ width, height });
    }
  }
});

test("the sign-in screen links the icons and shows the brand mark", async ({ page }) => {
  await page.goto("/sign-in");
  const head = page.locator("head");
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/apple-touch-icon.png",
  );
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("sizes", "180x180");
  await expect(head.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveAttribute(
    "sizes",
    "32x32",
  );
  await expect(head.locator('link[rel="icon"][href="/icon.svg"]')).toHaveAttribute(
    "type",
    "image/svg+xml",
  );

  const mark = page.getByTestId("brand-mark");
  await expect(mark).toHaveText(t("app.name"));
  const image = mark.locator("img");
  await expect(image).toHaveAttribute("src", "/icon.svg");
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
  // The mark sits above the screen title.
  const markBox = await mark.boundingBox();
  const titleBox = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(markBox!.y + markBox!.height).toBeLessThan(titleBox!.y);
});
