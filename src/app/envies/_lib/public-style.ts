/**
 * The public wishlist page's only stylesheet (018 ui-routes § Public page): Aube colours as CSS
 * variables, light by default and dark through `prefers-color-scheme`, system font stacks, one
 * column of at most 40rem. It is inlined in a `<style>` element that the page CSP allows by hash
 * alone, so any edit here must update `PUBLIC_STYLE_SHA256` (a unit test computes it).
 */
export const PUBLIC_STYLE = [
  ":root{color-scheme:light dark;--encre:#171a2f;--brume:#f4f3f8;--carte:#ffffff;--trait:#e3e1ec;--sourdine:#67647d;--livre:#c2456b}",
  "@media (prefers-color-scheme:dark){:root{--encre:#eeedf6;--brume:#11121e;--carte:#1a1c2c;--trait:#2c2e43;--sourdine:#a3a0b9;--livre:#e77a9a}}",
  "*{box-sizing:border-box}",
  "html{-webkit-text-size-adjust:100%;text-size-adjust:100%}",
  'body{margin:0;background:var(--brume);color:var(--encre);font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
  "main{max-width:40rem;margin:0 auto;padding:2rem 1rem 3rem}",
  "h1{margin:0 0 .5rem;font:800 1.5rem/1.25 ui-rounded,system-ui,sans-serif;overflow-wrap:anywhere}",
  "main>p{margin:0;color:var(--sourdine);font-size:.9375rem}",
  "ul{list-style:none;margin:1.5rem 0 1rem;padding:0;display:grid;gap:.75rem}",
  "li{display:flex;gap:.875rem;align-items:flex-start;background:var(--carte);border:1px solid var(--trait);border-radius:14px;padding:.875rem}",
  "li>img,.ph{flex:none;width:56px;height:84px;border-radius:6px;object-fit:cover;background:color-mix(in srgb,var(--livre) 24%,var(--carte))}",
  "li>div{min-width:0}",
  "h2{margin:0;font:700 1rem/1.35 ui-rounded,system-ui,sans-serif;overflow-wrap:anywhere}",
  "li p{margin:.125rem 0 0;font-size:.9375rem;overflow-wrap:anywhere}",
  ".ed,.isbn{color:var(--sourdine)}",
  ".isbn{font-variant-numeric:tabular-nums;-webkit-user-select:all;user-select:all}",
  "main>.foot{margin-top:2rem;font-size:.8125rem}",
].join("");

/** base64 SHA-256 of `PUBLIC_STYLE`, the `'sha256-…'` source of the page CSP's `style-src`. */
export const PUBLIC_STYLE_SHA256 = "V/HV297qDkf6BLyGH/p8xszQqffZsWErT5DtQG+KAHc=";
