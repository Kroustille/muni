import { describe, expect, it } from "vitest";

import { PUBLIC_STYLE_SHA256 } from "@/app/envies/_lib/public-style";
import {
  contentSecurityPolicy,
  securityHeaders,
  shareSecurityHeaders,
} from "@/composition/security-headers";

const asRecord = (headers: { key: string; value: string }[]) =>
  Object.fromEntries(headers.map(({ key, value }) => [key, value]));

describe("security headers", () => {
  it("sends the hardening headers in production", () => {
    const headers = asRecord(securityHeaders({ dev: false }));
    expect(headers).toMatchObject({
      "Strict-Transport-Security": "max-age=31536000",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    });
    expect(headers["Content-Security-Policy"]).toBe(contentSecurityPolicy({ dev: false }));
  });

  it("uses a same-origin policy that lets the zbar WASM scanner compile", () => {
    expect(contentSecurityPolicy({ dev: false })).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self'",
        "manifest-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join("; "),
    );
  });

  it("never pins HSTS on a dev server and allows the eval React dev tooling needs", () => {
    const headers = asRecord(securityHeaders({ dev: true }));
    expect(headers["Strict-Transport-Security"]).toBeUndefined();
    expect(headers["Content-Security-Policy"]).toContain(
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval'",
    );
    expect(contentSecurityPolicy({ dev: false })).not.toContain("'unsafe-eval'");
  });
});

describe("share link headers (018)", () => {
  it("locks the public page down: no cache, no referrer, no index, styles by hash only", () => {
    expect(asRecord(shareSecurityHeaders("page"))).toEqual({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; style-src 'sha256-${PUBLIC_STYLE_SHA256}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
  });

  it("gives its covers the same headers with an image policy", () => {
    expect(asRecord(shareSecurityHeaders("image"))).toEqual({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Content-Security-Policy": "default-src 'none'",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
  });

  it("never sets a cookie or allows a script", () => {
    for (const kind of ["page", "image"] as const) {
      const headers = asRecord(shareSecurityHeaders(kind));
      expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain("set-cookie");
      expect(headers["Content-Security-Policy"]).not.toContain("script-src");
      expect(headers["Content-Security-Policy"]).not.toContain("unsafe");
    }
  });
});
