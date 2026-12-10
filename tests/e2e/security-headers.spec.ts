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
  expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
  expect(headers["x-powered-by"]).toBeUndefined();
});

/** CSP violations reported by the page (event) or the browser (console). */
async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  const consoleViolations: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (/Content Security Policy|Refused to (load|execute|compile|connect|apply|frame)/i.test(text)) {
      consoleViolations.push(text);
    }
  });
  await page.addInitScript(() => {
    const store: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = store;
    document.addEventListener("securitypolicyviolation", (event) => {
      store.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return async () => {
    const fromPage = await page
      .evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])
      .catch(() => []);
    return [...consoleViolations, ...fromPage];
  };
}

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
  }

  const wasm = page.waitForResponse((response) => /\.wasm(\?|$)/.test(response.url()));
  await page.getByTestId("nav-quick-add").click();
  await quickAdd.sheet(page).getByRole("button", { name: t("quickAdd.scan") }).click();
  await expect(page.getByRole("dialog", { name: t("books.scan.title") })).toBeVisible();
  expect((await wasm).status()).toBe(200);
  // Let the scanner compile the module and decode a few frames.
  await page.waitForTimeout(1_500);

  expect(await violations()).toEqual([]);
});
