import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { BRAND_MARK_SRC, ICON_LINKS, MAIL_ICON_PATH, MANIFEST_ICONS } from "@/app/app-icons";
import manifest from "@/app/manifest";
import { decodePng, isOpaque, isPng, pngSize, readIco } from "../../helpers/png";

const ROOT = process.cwd();
const publicFile = (url: string) => join(ROOT, "public", url);
const readPublic = (url: string) => readFileSync(publicFile(url));

describe("PWA manifest icons", () => {
  const icons = manifest().icons ?? [];

  it("lists the SVG, 192 and 512 PNGs for any purpose and a separate maskable 512", () => {
    expect(icons).toEqual(MANIFEST_ICONS);
    expect(icons.map(({ src, sizes, purpose }) => `${src} ${sizes} ${purpose}`)).toEqual([
      "/icon.svg any any",
      "/icons/icon-192.png 192x192 any",
      "/icons/icon-512.png 512x512 any",
      "/icons/icon-maskable-512.png 512x512 maskable",
    ]);
  });

  it.each(icons.filter(({ type }) => type === "image/png"))(
    "$src exists in public/ at its declared size",
    ({ src, sizes }) => {
      const [width, height] = sizes!.split("x").map(Number);
      expect(pngSize(readPublic(src))).toEqual({ width, height });
    },
  );

  it("draws the maskable icon full bleed: an opaque square", () => {
    const maskable = icons.find(({ purpose }) => purpose === "maskable")!;
    expect(isOpaque(decodePng(readPublic(maskable.src)))).toBe(true);
  });

  it("serves the SVG icon from public/", () => {
    const svg = readPublic("/icon.svg").toString("utf8");
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512">/);
  });
});

describe("head icon links", () => {
  it("points iOS at a 180 px opaque apple-touch-icon (iOS paints transparency black)", () => {
    expect(ICON_LINKS.apple).toEqual([
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ]);
    const png = decodePng(readPublic("/apple-touch-icon.png"));
    expect([png.width, png.height]).toEqual([180, 180]);
    expect(isOpaque(png)).toBe(true);
  });

  it("offers favicon.ico for old browsers and the SVG favicon for the others", () => {
    expect(ICON_LINKS.icon).toEqual([
      // "32x32" rather than "any", so Chrome picks the SVG over the ICO.
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ]);
  });

  it("packs 16, 32 and 48 px PNG images into favicon.ico", () => {
    const images = readIco(readPublic("/favicon.ico"));
    expect(images.map(({ size }) => size)).toEqual([16, 32, 48]);
    for (const { size, image } of images) {
      expect(isPng(image)).toBe(true);
      expect(pngSize(image)).toEqual({ width: size, height: size });
    }
  });

  it("is what the root layout declares", () => {
    const layout = readFileSync(join(ROOT, "src/app/layout.tsx"), "utf8");
    expect(layout).toMatch(/icons: ICON_LINKS,/);
  });
});

describe("icon files", () => {
  it("keeps /icons/icon-192.png at its path: the sign-in mail embeds it", () => {
    expect(MAIL_ICON_PATH).toBe("/icons/icon-192.png");
    expect(pngSize(readPublic(MAIL_ICON_PATH))).toEqual({ width: 192, height: 192 });
  });

  it("shows the app icon's tile as the in-app brand mark", () => {
    expect(BRAND_MARK_SRC).toBe("/icon.svg");
    expect(existsSync(publicFile(BRAND_MARK_SRC))).toBe(true);
  });

  it("were rendered from the direction the generator ships", () => {
    const script = readFileSync(join(ROOT, "scripts/dev/render-icons.mjs"), "utf8");
    const direction = script.match(/^const DIRECTION = "([a-z-]+)";$/m)?.[1];
    expect(direction).toBeTruthy();
    const source = readFileSync(join(ROOT, `assets/brand/${direction}.svg`), "utf8");
    const icon = readPublic("/icon.svg").toString("utf8");
    const shapes = [...source.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d);
    expect(shapes.length).toBeGreaterThan(0);
    for (const d of shapes) expect(icon).toContain(` d="${d}"`);
  });
});
