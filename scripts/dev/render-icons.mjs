#!/usr/bin/env node
// Renders Muni's app icons from the hand-written SVGs in assets/brand/ with Playwright's
// Chromium (no image library): SVG and ICO favicons, the iPhone home-screen icon and the PWA
// manifest icons. `--boards` draws comparison boards of every direction instead.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

/** The direction shipped in public/. To switch: change this line, rerun, commit public/. */
const DIRECTION = "signet";

const USAGE = `Usage: node scripts/dev/render-icons.mjs [--direction <name>] [--out <dir>]
       node scripts/dev/render-icons.mjs --boards <dir> [--directions <a,b,…>] [--fonts-from <.next dir>]
                                         [--brand-dir <dir>]

Without --boards, renders assets/brand/<direction>.svg (default "${DIRECTION}", the DIRECTION
constant at the top of this script) into --out (default public/):
  icon.svg                     rounded tile: SVG favicon and the in-app brand mark
  favicon.ico                  rounded tile at 16, 32 and 48 px (PNG entries)
  apple-touch-icon.png         180 px opaque square (iOS rounds the corners itself)
  icons/icon-192.png           rounded tile, manifest purpose "any" (also used by the sign-in mail)
  icons/icon-512.png           rounded tile, manifest purpose "any"
  icons/icon-maskable-512.png  opaque square, motif inside the 80 % safe zone ("maskable")

With --boards, writes board-<direction>.png for every assets/brand/*.svg (or only the
--directions listed, in that order) and board-all.png with them side by side:
the icon on light and dark iPhone home screens, the favicon in light and dark browser tabs,
the Android adaptive crops and the sign-in brand mark. Gabarito and Figtree come from a built
.next (default: this checkout's); without one the boards fall back to system fonts.

Source format (assets/brand/<name>.svg): viewBox 0 0 512 512, full-bleed opaque ground, then
<g id="motif"> as the LAST child (scaled about the centre for the maskable icon by the root
attribute data-maskable-scale, default 0.8). <title> and <desc> name the direction on boards.`;

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");

/** iOS-like corner radius of the rounded tile, in 512 units (22.5 %). */
const TILE_RADIUS = 115;

let args;
try {
  args = parseArgs({
    options: {
      direction: { type: "string" },
      out: { type: "string" },
      boards: { type: "string" },
      directions: { type: "string" },
      "fonts-from": { type: "string" },
      "brand-dir": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  }).values;
} catch (error) {
  console.error(`render-icons: ${error.message}\n\n${USAGE}`);
  process.exit(2);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
const BRAND_DIR = resolve(args["brand-dir"] ?? join(root, "assets/brand"));

// ---------------------------------------------------------------------------------------------
// SVG variants

function readDirection(name) {
  const file = join(BRAND_DIR, `${name}.svg`);
  if (!existsSync(file)) {
    console.error(`render-icons: no ${file}`);
    process.exit(2);
  }
  const source = readFileSync(file, "utf8");
  const open = source.match(/<svg\b[^>]*>/);
  const end = source.lastIndexOf("</svg>");
  if (!open || end < 0) throw new Error(`${file}: not an <svg> document`);
  const scale = Number(open[0].match(/data-maskable-scale="([\d.]+)"/)?.[1] ?? 0.8);
  const text = (tag) => source.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1]?.trim() ?? "";
  const body = source
    .slice(open.index + open[0].length, end)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(title|desc)>[^<]*<\/\1>/g, "")
    .replace(/>\s+</g, "><")
    .trim();
  if (!body.includes('<g id="motif"')) throw new Error(`${file}: no <g id="motif">`);
  return { name, title: text("title") || name, desc: text("desc"), body, scale };
}

const svgDocument = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`;

/** Full-bleed opaque square: the platform (iOS) applies its own mask. */
const square = (direction) => svgDocument(direction.body);

/** Rounded tile with transparent corners: favicons, the in-app mark, manifest "any". */
const tile = (direction) =>
  svgDocument(
    `<clipPath id="t"><rect width="512" height="512" rx="${TILE_RADIUS}"/></clipPath>` +
      `<g clip-path="url(#t)">${direction.body}</g>`,
  );

/** Opaque square with the motif scaled into the maskable safe zone (centre circle, 80 %). */
function maskable(direction) {
  const at = direction.body.indexOf('<g id="motif"');
  const s = direction.scale;
  return svgDocument(
    `${direction.body.slice(0, at)}<g transform="translate(256 256) scale(${s}) translate(-256 -256)">` +
      `${direction.body.slice(at)}</g>`,
  );
}

const dataUrl = (type, content) => `data:${type};base64,${Buffer.from(content).toString("base64")}`;

// ---------------------------------------------------------------------------------------------
// Rasterizing with Chromium

function chromiumEnv() {
  const libDir = execFileSync(join(here, "playwright-libs.sh"), ["--quiet"], {
    encoding: "utf8",
  }).trim();
  if (!libDir) return process.env;
  const current = process.env.LD_LIBRARY_PATH;
  return { ...process.env, LD_LIBRARY_PATH: current ? `${libDir}:${current}` : libDir };
}

/** PNG of an SVG document at size×size (transparent where the SVG is). */
async function rasterize(page, svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}img{display:block}</style>` +
      `<img width="${size}" height="${size}" src="${dataUrl("image/svg+xml", svg)}">`,
  );
  await page.locator("img").evaluate((img) => img.decode());
  return page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  });
}

/** ICO container with PNG entries (every browser since IE 11 / Vista reads them). */
function icoFile(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + 16 * entries.length;
  const directory = entries.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...directory, ...entries.map(({ png }) => png)]);
}

async function renderIcons(page, direction, outDir) {
  const written = [];
  const write = (file, content) => {
    const path = join(outDir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    written.push(file);
  };
  const tileSvg = tile(direction);
  write("icon.svg", `${tileSvg}\n`);
  const ico = [];
  for (const size of [16, 32, 48]) ico.push({ size, png: await rasterize(page, tileSvg, size) });
  write("favicon.ico", icoFile(ico));
  write("apple-touch-icon.png", await rasterize(page, square(direction), 180));
  write("icons/icon-192.png", await rasterize(page, tileSvg, 192));
  write("icons/icon-512.png", await rasterize(page, tileSvg, 512));
  write("icons/icon-maskable-512.png", await rasterize(page, maskable(direction), 512));
  return written;
}

// ---------------------------------------------------------------------------------------------
// Comparison boards

/** Gabarito and Figtree (latin subsets) from a built .next, as data URLs; null when absent. */
function findFonts(nextDir) {
  const cssDir = join(nextDir, "static/css");
  if (!existsSync(cssDir)) return null;
  const fonts = {};
  for (const name of readdirSync(cssDir).filter((file) => file.endsWith(".css"))) {
    const css = readFileSync(join(cssDir, name), "utf8");
    for (const [face] of css.matchAll(/@font-face\{[^}]*\}/g)) {
      const family = face.match(/font-family:([^;]+);/)?.[1];
      const url = face.match(/url\(\/_next\/(static\/media\/[^)]+\.woff2)\)/)?.[1];
      if (!family || !url || !face.includes("u+00??")) continue;
      const path = join(nextDir, url);
      if ((family === "Gabarito" || family === "Figtree") && existsSync(path)) {
        fonts[family] = dataUrl("font/woff2", readFileSync(path));
      }
    }
  }
  return fonts.Gabarito && fonts.Figtree ? fonts : null;
}

/** Generic neighbour icons for the home-screen mock (not real apps). */
const NEIGHBOURS = {
  meteo: {
    label: "Météo",
    svg: svgDocument(
      `<rect width="512" height="512" fill="#3B82F6"/><circle cx="210" cy="210" r="86" fill="#FDE68A"/>` +
        `<path fill="#fff" d="M150 380h220a70 70 0 0 0 0-140 104 104 0 0 0-196 22 60 60 0 0 0-24 118z"/>`,
    ),
  },
  notes: {
    label: "Notes",
    svg: svgDocument(
      `<rect width="512" height="512" fill="#fff"/><rect width="512" height="136" fill="#FACC15"/>` +
        `<path stroke="#D4D4D8" stroke-width="18" d="M80 236h352M80 316h352M80 396h352"/>`,
    ),
  },
  messages: {
    label: "Messages",
    svg: svgDocument(
      `<rect width="512" height="512" fill="#22C55E"/>` +
        `<path fill="#fff" d="M256 112c-102 0-184 66-184 148 0 46 26 88 68 115-4 26-18 50-38 68 40-2 76-18 102-40 16 3 34 5 52 5 102 0 184-66 184-148s-82-148-184-148z"/>`,
    ),
  },
  photos: {
    label: "Photos",
    svg: svgDocument(
      `<rect width="512" height="512" fill="#fff"/>` +
        ["#F97316", "#FACC15", "#22C55E", "#06B6D4", "#6366F1", "#EC4899"]
          .map(
            (color, index) =>
              `<ellipse cx="256" cy="176" rx="56" ry="96" fill="${color}" opacity=".85" transform="rotate(${index * 60} 256 256)"/>`,
          )
          .join(""),
    ),
  },
};

const BOARD_CSS = (fonts) => `
${fonts ? `@font-face{font-family:Gabarito;font-weight:400 900;src:url(${fonts.Gabarito}) format("woff2")}` : ""}
${fonts ? `@font-face{font-family:Figtree;font-weight:300 900;src:url(${fonts.Figtree}) format("woff2")}` : ""}
*{box-sizing:border-box}
html,body{margin:0}
body{background:#ECEBF2;color:#171A2F;font-family:Figtree,system-ui,sans-serif;padding:40px;width:max-content}
h1{font-family:Gabarito,system-ui,sans-serif;font-weight:800;font-size:40px;margin:0 0 4px;letter-spacing:-.02em}
h2{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#67647D;margin:32px 0 12px}
.lede{font-size:18px;color:#67647D;margin:0 0 8px;max-width:1100px}
.row{display:flex;gap:24px;align-items:flex-start}
.col{display:flex;flex-direction:column}
.cap{font-size:13px;color:#67647D;margin-top:8px}
.home{display:flex;gap:44px;padding:44px 48px 36px;border-radius:28px}
.home.light{background:#E9E4F1}
.home.dark{background:#0E1020}
.app{display:flex;flex-direction:column;align-items:center;gap:12px;font-size:24px}
.home.light .app{color:#171A2F}
.home.dark .app{color:#fff}
.app img{display:block;border-radius:22.5%}
.strip{width:460px;padding:8px 8px 0;display:flex;gap:2px;font:12px/1 system-ui,sans-serif;border-radius:10px 10px 0 0}
.strip.light{background:#DFE1E5;color:#1F1F1F}
.strip.dark{background:#202124;color:#E8EAED}
.tab{height:34px;width:200px;display:flex;align-items:center;gap:8px;padding:0 12px;border-radius:8px 8px 0 0}
.strip.light .tab.on{background:#fff}
.strip.dark .tab.on{background:#35363A}
.tab .x{margin-left:auto;opacity:.6}
.tab img{display:block}
.globe{width:16px;height:16px;border-radius:50%;border:1.5px solid currentColor;opacity:.55}
.bar{width:460px;height:30px;border-radius:0 0 10px 10px}
.strip.light + .bar{background:#fff}
.strip.dark + .bar{background:#35363A}
.zoom{image-rendering:pixelated;display:block;border-radius:4px}
.checker{background:repeating-conic-gradient(#d9d8e0 0 25%,#f4f3f8 0 50%) 0 0/16px 16px}
.wall{padding:28px;border-radius:24px;background:#3B4A5E;display:flex;gap:28px;align-items:center}
.wall img{display:block}
.safe{position:relative}
.safe::after{content:"";position:absolute;inset:10%;border-radius:50%;border:2px dashed #fff;mix-blend-mode:difference}
.phone{width:390px;height:430px;border-radius:32px;padding:56px 16px 0;overflow:hidden;display:flex;flex-direction:column;gap:16px}
.phone.light{background:#F4F3F8;color:#171A2F}
.phone.dark{background:#11121E;color:#EEEDF6}
.brand{display:flex;align-items:center;gap:12px;margin:24px 0 28px}
.brand img{display:block}
.brand span{font-family:Gabarito,system-ui,sans-serif;font-weight:800;font-size:30px;letter-spacing:-.02em}
.phone h3{font-family:Gabarito,system-ui,sans-serif;font-weight:800;font-size:26px;margin:0;letter-spacing:-.02em}
.label{font-size:14px;font-weight:600}
.field{height:48px;border-radius:12px;border:1px solid #8E8AA3;background:#fff}
.phone.dark .field{border-color:#6F6C86;background:#1A1C2C}
.btn{height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:600;color:#1B1310}
.phone.light .btn{background:#FF7A45}
.phone.dark .btn{background:#FF8E5E}
.sidebar{width:240px;padding:20px 12px;border-radius:16px;display:flex;align-items:center;gap:10px}
.sidebar.light{background:#fff;border:1px solid #E3E1EC}
.sidebar.dark{background:#1A1C2C;border:1px solid #2C2E43;color:#EEEDF6}
.sidebar span{font-family:Gabarito,system-ui,sans-serif;font-weight:800;font-size:24px;letter-spacing:-.02em}
`;

const img = (src, size, extra = "") =>
  `<img src="${src}" width="${size}" height="${size}" alt="" ${extra}>`;

function homeScreen(theme, icons, size) {
  const apps = icons
    .map(({ src, label }) => `<div class="app">${img(src, size)}<span>${label}</span></div>`)
    .join("");
  return `<div class="home ${theme}">${apps}</div>`;
}

function tabStrip(theme, favicon, zoom) {
  const size = 16;
  return `<div style="zoom:${zoom}"><div class="strip ${theme}">
    <div class="tab on">${img(favicon, size)}<span>Muni</span><span class="x">✕</span></div>
    <div class="tab"><div class="globe"></div><span>Nouvel onglet</span><span class="x">✕</span></div>
  </div><div class="bar"></div></div>`;
}

function signIn(theme, mark) {
  return `<div class="phone ${theme}">
    <div class="brand">${img(mark, 52)}<span>Muni</span></div>
    <h3>Connexion</h3>
    <div class="label">Adresse e-mail</div>
    <div class="field"></div>
    <div class="btn">Recevoir un lien de connexion</div>
  </div>`;
}

function sidebar(theme, mark) {
  return `<div class="sidebar ${theme}">${img(mark, 32)}<span>Muni</span></div>`;
}

/** Everything one direction's boards need, rendered once. */
async function prepare(page, direction) {
  const tileSvg = tile(direction);
  const png = async (svg, size) => dataUrl("image/png", await rasterize(page, svg, size));
  return {
    direction,
    tile: dataUrl("image/svg+xml", tileSvg),
    apple: await png(square(direction), 180),
    maskable: await png(maskable(direction), 512),
    fav16: await png(tileSvg, 16),
    fav32: await png(tileSvg, 32),
  };
}

function neighbour(name) {
  return { src: dataUrl("image/svg+xml", NEIGHBOURS[name].svg), label: NEIGHBOURS[name].label };
}

function directionBoard(icons, css) {
  const { direction } = icons;
  const muni = { src: icons.apple, label: "Muni" };
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}</style></head><body>
  <h1>${direction.title}</h1><p class="lede">${direction.desc}</p>
  <h2>iPhone · écran d'accueil (180 px, masque iOS)</h2>
  <div class="row">
    ${homeScreen("light", [neighbour("meteo"), muni, neighbour("notes")], 180)}
    ${homeScreen("dark", [neighbour("messages"), muni, neighbour("photos")], 180)}
  </div>
  <h2>Onglet du navigateur · favicon 16 px et 32 px</h2>
  <div class="row">
    <div class="col" style="gap:16px">${tabStrip("light", icons.tile, 1)}${tabStrip("dark", icons.tile, 1)}
      <div class="row">
        <div class="col">${img(icons.fav16, 128, 'class="zoom checker"')}<div class="cap">16 px, pixels ×8</div></div>
        <div class="col">${img(icons.fav32, 128, 'class="zoom checker"')}<div class="cap">32 px, pixels ×4</div></div>
      </div>
    </div>
    <div class="col" style="gap:16px">${tabStrip("light", icons.tile, 2)}${tabStrip("dark", icons.tile, 2)}<div class="cap">Écran Retina : favicon à 32 px</div></div>
  </div>
  <h2>Android · icône adaptative (maskable)</h2>
  <div class="row">
    <div class="wall">
      ${img(icons.maskable, 160, 'style="border-radius:50%"')}
      ${img(icons.maskable, 160, 'style="border-radius:32%"')}
      ${img(icons.maskable, 160, 'style="border-radius:12%"')}
    </div>
    <div class="col"><div class="safe">${img(icons.maskable, 214, 'style="display:block"')}</div><div class="cap">Zone sûre (cercle de 80 %)</div></div>
  </div>
  <h2>Dans l'app · écran de connexion et barre latérale</h2>
  <div class="row">
    ${signIn("light", icons.tile)}
    ${signIn("dark", icons.tile)}
    <div class="col" style="gap:16px">${sidebar("light", icons.tile)}${sidebar("dark", icons.tile)}</div>
  </div>
  </body></html>`;
}

function allBoard(sets, css) {
  const column = (icons) => {
    const muni = { src: icons.apple, label: "Muni" };
    return `<div class="col" style="gap:20px;width:560px">
      <div><h1 style="font-size:32px">${icons.direction.title}</h1><p class="lede" style="font-size:15px">${icons.direction.desc}</p></div>
      ${homeScreen("light", [neighbour("meteo"), muni], 150)}
      ${homeScreen("dark", [neighbour("messages"), muni], 150)}
      ${tabStrip("light", icons.tile, 1)}${tabStrip("dark", icons.tile, 1)}
      <div class="row">${img(icons.fav16, 128, 'class="zoom checker"')}${img(icons.fav32, 128, 'class="zoom checker"')}
        <div class="wall" style="padding:20px">${img(icons.maskable, 128, 'style="border-radius:50%"')}</div></div>
      <div class="row" style="gap:16px"><div style="zoom:.7">${signIn("light", icons.tile)}</div><div style="zoom:.7">${signIn("dark", icons.tile)}</div></div>
    </div>`;
  };
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}
    .home{gap:32px;padding:32px 36px 28px}.app{font-size:20px}
  </style></head><body><div class="row" style="gap:48px">${sets.map(column).join("")}</div></body></html>`;
}

async function renderBoards(page, outDir, fontsFrom) {
  mkdirSync(outDir, { recursive: true });
  const fonts = findFonts(fontsFrom);
  if (!fonts) console.log(`render-icons: no fonts in ${fontsFrom}, boards use system fonts`);
  const css = BOARD_CSS(fonts);
  const names =
    args.directions?.split(",").map((name) => name.trim()) ??
    readdirSync(BRAND_DIR)
      .filter((file) => file.endsWith(".svg"))
      .map((file) => basename(file, ".svg"))
      .sort();
  const sets = [];
  for (const name of names) sets.push(await prepare(page, readDirection(name)));
  const files = [];
  const shoot = async (html, file) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    const path = join(outDir, file);
    await page.screenshot({ path, fullPage: true });
    files.push(path);
  };
  for (const icons of sets)
    await shoot(directionBoard(icons, css), `board-${icons.direction.name}.png`);
  await shoot(allBoard(sets, css), "board-all.png");
  return files;
}

// ---------------------------------------------------------------------------------------------

const browser = await chromium.launch({ env: chromiumEnv() });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  if (args.boards) {
    const files = await renderBoards(
      page,
      resolve(args.boards),
      resolve(args["fonts-from"] ?? join(root, ".next")),
    );
    for (const file of files) console.log(file);
  } else {
    const name = args.direction ?? DIRECTION;
    const outDir = resolve(args.out ?? join(root, "public"));
    const written = await renderIcons(page, readDirection(name), outDir);
    console.log(`render-icons: ${name} → ${outDir}`);
    for (const file of written) console.log(`  ${file}`);
  }
} finally {
  await browser.close();
}
