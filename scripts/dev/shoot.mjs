#!/usr/bin/env node
// Signs in through a magic link (Mailpit) and screenshots routes in mobile/desktop, light/dark.
// Run against a server started with scripts/dev/serve.sh (its APP_URL matches the port).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

const USAGE = `Usage: node scripts/dev/shoot.mjs --port <p> --out <dir> [options] <route…>

Signs in as --email through the magic link (Mailpit API, filtered by recipient and send
time; never deletes mail; presses « Continuer » on /auth/verify), then screenshots each
route in each variant:
  mobile-*  390×844 @3x (touch)     desktop-*  1440×900 @1x
  *-light / *-dark: prefers-color-scheme + the app's own theme (localStorage "muni-theme")
Pages are captured full length with the viewport grown to the document height, so the fixed
bottom nav sits at the real bottom. The Next dev overlay is hidden; service workers are
blocked unless --allow-sw. Files: <out>/<NN>-<route-slug>-<variant>.png
The session cookie is kept in \${TMPDIR:-/tmp}/muni-shoot-session-<port>-<email>.json and
reused while the server accepts it: the server sends 3 links per email per 15 minutes.

Options:
  --port <p>          app port (required; 3000 refused unless --allow-3000)
  --out <dir>         output directory (created)
  --email <address>   account to sign in (default designer-demo@muni.test)
  --variants <list>   comma-separated (default mobile-light,mobile-dark,desktop-light)
                      choices: mobile-light, mobile-dark, desktop-light, desktop-dark
  --steps <module>    ESM module: export default async (page, { route, variant, baseUrl }) => {}
                      run after each navigation (open a sheet, type in quick-add…)
  --mailpit <url>     Mailpit HTTP API (default $MAILPIT_URL or http://localhost:8025)
  --allow-sw          let the service worker run
  --allow-3000        permit port 3000

Example: node scripts/dev/shoot.mjs --port 3501 --out "\${TMPDIR:-/tmp}/muni-shots" /library /`;

const VARIANTS = {
  "mobile-light": { mobile: true, theme: "light" },
  "mobile-dark": { mobile: true, theme: "dark" },
  "desktop-light": { mobile: false, theme: "light" },
  "desktop-dark": { mobile: false, theme: "dark" },
};
const MOBILE = { width: 390, height: 844, scale: 3 };
const DESKTOP = { width: 1440, height: 900, scale: 1 };
/** Chromium cannot capture more than ~16k device pixels in one dimension. */
const MAX_DEVICE_PX = 16_000;
const CLOCK_SKEW_MS = 2_000;

function fail(message) {
  console.error(`shoot: ${message}`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: "string" },
      out: { type: "string" },
      email: { type: "string", default: "designer-demo@muni.test" },
      variants: { type: "string", default: "mobile-light,mobile-dark,desktop-light" },
      steps: { type: "string" },
      mailpit: { type: "string", default: process.env.MAILPIT_URL ?? "http://localhost:8025" },
      "allow-sw": { type: "boolean", default: false },
      "allow-3000": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(`${error.message}\n\n${USAGE}`);
}
const { values: opts, positionals: routes } = args;
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!opts.port || !opts.out || routes.length === 0)
  fail(`--port, --out and a route are required\n\n${USAGE}`);
const port = Number(opts.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`invalid port ${opts.port}`);
if (port === 3000 && !opts["allow-3000"]) {
  fail(
    "port 3000 is reserved for the owner's dev server; pick another port (or pass --allow-3000)",
  );
}
const variants = opts.variants
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
for (const v of variants)
  if (!VARIANTS[v]) fail(`unknown variant ${v} (${Object.keys(VARIANTS).join(", ")})`);
const baseUrl = `http://localhost:${port}`;
const outDir = resolve(opts.out);
mkdirSync(outDir, { recursive: true });
const steps = opts.steps ? (await import(pathToFileURL(resolve(opts.steps)).href)).default : null;
if (opts.steps && typeof steps !== "function") fail(`${opts.steps} has no default export function`);

const here = dirname(fileURLToPath(import.meta.url));
function chromiumEnv() {
  // Same library fix as pw-env.sh, without asking the caller to source it.
  const libDir = execFileSync(join(here, "playwright-libs.sh"), ["--quiet"], {
    encoding: "utf8",
  }).trim();
  if (!libDir) return process.env;
  const current = process.env.LD_LIBRARY_PATH;
  return { ...process.env, LD_LIBRARY_PATH: current ? `${libDir}:${current}` : libDir };
}

const slug = (route) => {
  const s = route
    .replace(/^https?:\/\/[^/]+/, "")
    .replace(/[?#=&/]+/g, "-")
    .replace(/[^a-zA-Z0-9-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return s || "home";
};

async function readMagicLink(email, since) {
  const query = encodeURIComponent(`to:"${email}"`);
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${opts.mailpit}/api/v1/search?query=${query}`);
    if (!res.ok) fail(`Mailpit search failed (${res.status}) at ${opts.mailpit}`);
    const { messages } = await res.json();
    const mine = messages.find(
      (m) =>
        m.To.some((to) => to.Address.toLowerCase() === email.toLowerCase()) &&
        Date.parse(m.Created) >= since - CLOCK_SKEW_MS,
    );
    if (mine) {
      const { Text } = await (await fetch(`${opts.mailpit}/api/v1/message/${mine.ID}`)).json();
      const match = Text.match(/https?:\/\/\S+\/auth\/verify\?token=[^\s>"')]+/);
      if (match) return match[0];
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  fail(
    `no magic link for ${email} in Mailpit (${opts.mailpit}) within 20s (the server sends 3 per email per 15 minutes; restart it to reset)`,
  );
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {
    console.error(
      `shoot: warning: ${page.url()} never reached network idle (15s); capturing anyway`,
    );
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((img) => !img.complete)
        .map(
          (img) =>
            new Promise(
              (r) => img.addEventListener("loadend", r, { once: true }) || setTimeout(r, 5000),
            ),
        ),
    );
  });
}

/** Grows the viewport to the document height so fixed elements land at the real bottom. */
async function fitToDocument(page, base) {
  const maxHeight = Math.floor(MAX_DEVICE_PX / base.scale);
  let truncated = false;
  for (let i = 0; i < 5; i++) {
    const height = await page.evaluate(() => {
      const vh = window.innerHeight;
      let h = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0);
      // Viewport-tall panes that scroll on their own (desktop sidebar…) need room too.
      for (const el of document.querySelectorAll("body *")) {
        if (el.clientHeight < vh / 2 || el.scrollHeight <= el.clientHeight + 1) continue;
        const { overflowY } = getComputedStyle(el);
        if (overflowY === "auto" || overflowY === "scroll")
          h = Math.max(h, vh + el.scrollHeight - el.clientHeight);
      }
      return Math.ceil(h);
    });
    let target = Math.max(base.height, height);
    if (target > maxHeight) {
      target = maxHeight;
      truncated = true;
    }
    if (page.viewportSize().height === target) break;
    await page.setViewportSize({ width: base.width, height: target });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
  }
  return truncated;
}

/** Restores a saved session cookie; true when the server still accepts it. */
async function reuseSession(context, file) {
  let cookies;
  try {
    cookies = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return false;
  }
  if (!Array.isArray(cookies) || cookies.length === 0) return false;
  await context.addCookies(cookies);
  const res = await context.request.get(`${baseUrl}/api/auth/session`);
  if (res.ok()) return true;
  await context.clearCookies();
  return false;
}

/** Requests a magic link (same-origin), opens it and confirms on /auth/verify. */
async function signInWithMagicLink(page) {
  const since = Date.now();
  const res = await page.context().request.post(`${baseUrl}/api/auth/magic-link`, {
    data: { email: opts.email },
    headers: { origin: baseUrl },
  });
  if (!res.ok())
    fail(
      `POST ${baseUrl}/api/auth/magic-link → ${res.status()} (is the app running? scripts/dev/serve.sh status ${port})`,
    );
  const link = new URL(await readMagicLink(opts.email, since));
  if (link.origin !== baseUrl) {
    fail(
      `the magic link points to ${link.origin}, not ${baseUrl}: start the server with APP_URL=${baseUrl} (scripts/dev/serve.sh start ${port})`,
    );
  }
  await page.goto(link.href);
  if (new URL(page.url()).pathname.startsWith("/sign-in"))
    fail(`the magic link was refused (landed on ${page.url()})`);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== "/auth/verify", { timeout: 15_000 }),
    page.locator('form[action="/auth/verify/confirm"] button[type="submit"]').click(),
  ]);
}

const browser = await chromium.launch({ env: chromiumEnv() });
const files = [];
try {
  // 1. Sign in once; every variant reuses the session cookie and the local (IndexedDB) data.
  const signInContext = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  const signInPage = await signInContext.newPage();
  const sessionFile = join(
    tmpdir(),
    `muni-shoot-session-${port}-${opts.email.replace(/[^a-zA-Z0-9]+/g, "_")}.json`,
  );
  if (await reuseSession(signInContext, sessionFile)) {
    await signInPage.goto(`${baseUrl}/`);
  } else {
    await signInWithMagicLink(signInPage);
    const cookies = await signInContext.cookies(baseUrl);
    writeFileSync(sessionFile, JSON.stringify(cookies.filter((c) => c.name === "muni_session")), {
      mode: 0o600,
    });
  }
  if (new URL(signInPage.url()).pathname.startsWith("/sign-in"))
    fail(`sign-in failed (landed on ${signInPage.url()})`);
  await settle(signInPage);
  const storageState = await signInContext.storageState({ indexedDB: true });
  await signInContext.close();

  // 2. Screenshots.
  for (const variant of variants) {
    const { mobile, theme } = VARIANTS[variant];
    const base = mobile ? MOBILE : DESKTOP;
    const context = await browser.newContext({
      storageState,
      viewport: { width: base.width, height: base.height },
      deviceScaleFactor: base.scale,
      isMobile: mobile,
      hasTouch: mobile,
      colorScheme: theme,
      locale: "fr-FR",
      timezoneId: "Europe/Paris",
      serviceWorkers: opts["allow-sw"] ? "allow" : "block",
    });
    await context.addInitScript((wanted) => {
      try {
        localStorage.setItem("muni-theme", wanted);
      } catch {
        /* storage disabled */
      }
      const hideOverlay = () => {
        const style = document.createElement("style");
        style.textContent =
          "nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }";
        document.head.appendChild(style);
      };
      if (document.head) hideOverlay();
      else document.addEventListener("DOMContentLoaded", hideOverlay, { once: true });
    }, theme);
    const page = await context.newPage();
    for (const [index, route] of routes.entries()) {
      const target = new URL(route, baseUrl).href;
      await page.setViewportSize({ width: base.width, height: base.height });
      await page.goto(target, { waitUntil: "load" });
      if (new URL(page.url()).pathname.startsWith("/sign-in") && !route.startsWith("/sign-in")) {
        fail(`${route} redirected to sign-in (session not accepted)`);
      }
      await settle(page);
      if (steps) {
        await steps(page, { route, variant, baseUrl });
        await settle(page);
      }
      await fitToDocument(page, base);
      await settle(page); // lazy images revealed by the taller viewport
      const truncated = await fitToDocument(page, base);
      const file = join(
        outDir,
        `${String(index + 1).padStart(2, "0")}-${slug(route)}-${variant}.png`,
      );
      await page.screenshot({ path: file, animations: "disabled" });
      const { height } = page.viewportSize();
      files.push(
        `${file}  (${base.width}×${height} @${base.scale}x${truncated ? ", truncated" : ""})`,
      );
    }
    await context.close();
  }
} finally {
  await browser.close();
}
for (const line of files) console.log(line);
