import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, securityHeaders } from "@/composition/security-headers";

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
