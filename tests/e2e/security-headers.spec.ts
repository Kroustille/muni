import { expect, test, type Page } from "@playwright/test";

import { addItem, openItem, quickAdd, signIn, t } from "./list-helpers";

// A fake camera lets the scanner sheet start, so the zbar WASM module loads under the CSP.
test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

test("serves the security headers on /", async ({ request }) => {
  const response = await request.get("/", { maxRedirects: 0 });
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("'wasm-unsafe-eval'");
  expect(headers["strict-transport-security"]).toBe("max-age=31536000");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=()");
  expect(headers["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
  expect(headers["x-powered-by"]).toBeUndefined();
  // Every page also carries the robots meta tag (root layout metadata).
  expect(await response.text()).toMatch(/<meta name="robots" content="noindex, nofollow"\s*\/?>/);
});

test("robots.txt disallows every crawler everywhere", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toMatch(/User-Agent: \*/i);
  expect(body).toMatch(/^Disallow: \/$/m);
  expect(body).not.toMatch(/^Allow:/m);
});

test("every kind of response says noindex, nofollow, noarchive", async ({ request }) => {
  const html = await (await request.get("/sign-in")).text();
  const script = html.match(/\/_next\/static\/[^"']+\.js/)?.[0];
  expect(script, "a /_next/static script in the sign-in page").toBeTruthy();
  const paths = [
    "/sign-in",
    "/robots.txt",
    "/manifest.webmanifest",
    "/sw.js",
    "/icon.svg",
    "/favicon.ico",
    "/apple-touch-icon.png",
    "/icons/icon-192.png",
    "/icons/icon-maskable-512.png",
    script!,
    "/api/auth/session",
    "/api/sync/pull?limit=10",
    "/api/covers/book?ol=1&size=s",
    "/no-such-page",
  ];
  for (const path of paths) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["x-robots-tag"], `${path} (${response.status()})`).toBe(
      "noindex, nofollow, noarchive",
    );
  }
});

/** CSP violations of every page the test visits, as the page (event) or browser (console) report them. */
async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (
      /Content Security Policy|Refused to (load|execute|compile|connect|apply|frame)/i.test(text)
    ) {
      violations.push(text);
    }
  });
  // A WASM compile refused by the CSP surfaces as an uncaught CompileError in the scanner.
  page.on("pageerror", (error) => {
    if (/WebAssembly|CompileError|unsafe-eval/i.test(`${error.name} ${error.message}`)) {
      violations.push(`${error.name}: ${error.message}`);
    }
  });
  // A binding survives navigations; the listener is added before any page script runs.
  await page.exposeFunction("reportCspViolation", (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { reportCspViolation(text: string): void }).reportCspViolation(
        `${event.violatedDirective} ${event.blockedURI} at ${event.sourceFile}:${event.lineNumber}:${event.columnNumber} on ${location.pathname}`,
      );
    });
  });
  return violations;
}

test.describe("on a phone", () => {
  // The barcode button lives in the quick-add field on phones.
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the main screens, the scanner and the service worker run without CSP violations", async ({
    page,
  }) => {
    const violations = await watchCsp(page);

    await page.goto("/sign-in");
    await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
    await signIn(page);
    const registered = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return Boolean(registration.active);
    });
    expect(registered).toBe(true);

    await addItem(page, "book", "Le Petit Prince");
    await openItem(page, "Le Petit Prince");

    for (const path of ["/", "/lists/books", "/souvenirs", "/progression", "/settings"]) {
      await page.goto(path);
      await expect(page.getByTestId("nav-quick-add")).toBeVisible();
      await page.waitForLoadState("networkidle");
    }

    const wasm = page.waitForResponse((response) => /\.wasm(\?|$)/.test(response.url()));
    await page.getByTestId("nav-quick-add").click();
    await quickAdd
      .sheet(page)
      .getByRole("button", { name: t("quickAdd.scan") })
      .click();
    await expect(page.getByRole("dialog", { name: t("books.scan.title") })).toBeVisible();
    const wasmResponse = await wasm;
    expect(wasmResponse.status()).toBe(200);
    // The page policy allows compiling that module (what zbar does on its first frame).
    const compiled = await page.evaluate(async (url) => {
      const bytes = await (await fetch(url)).arrayBuffer();
      await WebAssembly.compile(bytes);
      return true;
    }, wasmResponse.url());
    expect(compiled).toBe(true);
    // Let the scanner compile the module and decode a few frames.
    await page.waitForTimeout(1_500);

    expect(violations).toEqual([]);
  });
});
