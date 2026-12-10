/**
 * Response headers for every route (`next.config.ts`). Muni is a private, same-origin app:
 * covers come through `/api/covers`, fonts are self-hosted by `next/font`, catalogs are
 * fetched server-side, so the browser only ever talks to its own origin.
 */

export type SecurityHeader = { key: string; value: string };

/**
 * CSP without nonces (Next 16 guide), so pages stay static:
 * - `'unsafe-inline'` scripts: Next's inline RSC payload and the theme init script.
 * - `'wasm-unsafe-eval'`: compiling the zbar barcode scanner (WebAssembly, no JS eval).
 * - `'unsafe-inline'` styles: React `style` props and next/font.
 * - `data:`/`blob:` images: inline SVG data URIs and local previews.
 * Dev only: `'unsafe-eval'` for React's dev tooling (callstack reconstruction, webpack HMR).
 */
export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'",
    ...(dev ? ["'unsafe-eval'"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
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
  ].join("; ");
}

export function securityHeaders({ dev }: { dev: boolean }): SecurityHeader[] {
  return [
    // Production sits behind Caddy (TLS). Browsers ignore HSTS over plain http anyway; a dev
    // server never sends it, so an occasional https://localhost cannot pin localhost for a year.
    ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
    { key: "Content-Security-Policy", value: contentSecurityPolicy({ dev }) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The book barcode scanner needs the camera; nothing needs the microphone or location.
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    // Private app: never indexed, followed or archived (with robots.txt and the meta tag).
    { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  ];
}
