import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 016 style audit (T1617, FR-001, FR-004): screens draw only with the Aube tokens of
 * `src/app/globals.css`. No raw hex colour, no Tailwind palette colour, no legacy token name
 * (`bg-surface`, `text-muted`…, aliases kept only for the screens listed below), no `font-serif`.
 */
const ROOT = process.cwd();
const SCAN_ROOTS = ["src/components", "src/app"];

/** Colours that cannot be tokens: browser chrome and documents rendered outside the app CSS. */
const HEX_ALLOWED = new Set([
  "src/app/layout.tsx", // <meta name="theme-color"> per colour scheme
  "src/app/manifest.ts", // PWA manifest background and theme colours
  "src/app/envies/_lib/public-style.ts", // public wishlist page: its own inline CSS, no Tailwind
]);

/**
 * Screens being rebuilt by spec 022 (music practice, release 2): their legacy classes go with
 * that rebuild, then this list and the aliases in globals.css go away (016 T1626 remainder).
 */
const LEGACY_PENDING = ["src/components/music-practice/", "src/app/(app)/music-practice/"];

const COLOR_UTILITY =
  "(?:bg|text|border|border-[trblxy]|ring|ring-offset|outline|fill|stroke|from|via|to|divide|placeholder|decoration|accent|caret|shadow)";

const LEGACY_TOKEN = new RegExp(
  `(?<![\\w-])${COLOR_UTILITY}-(?:background|foreground|surface|border|muted|accent|accent-foreground|primary|primary-foreground|danger|destructive|success|ring)(?![\\w-])`,
  "gu",
);

const PALETTE = new RegExp(
  `(?<![\\w-])${COLOR_UTILITY}-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}(?![\\w-])`,
  "gu",
);

const HEX = /(?<![&\w])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/giu;

const FONT_SERIF = /(?<![\w-])font-serif(?![\w-])/gu;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/u.test(name) ? [path] : [];
  });
}

const files = SCAN_ROOTS.flatMap((root) => sourceFiles(join(ROOT, root))).map((path) => ({
  path: relative(ROOT, path).replaceAll("\\", "/"),
  lines: readFileSync(path, "utf8").split(/\r?\n/u),
}));

function offenders(pattern: RegExp, skip: (path: string) => boolean = () => false): string[] {
  return files.flatMap(({ path, lines }) =>
    skip(path)
      ? []
      : lines.flatMap((line, index) =>
          [...line.matchAll(pattern)].map((match) => `${path}:${index + 1} ${match[0]}`),
        ),
  );
}

const legacyPending = (path: string) => LEGACY_PENDING.some((prefix) => path.startsWith(prefix));

describe("style audit (016)", () => {
  it("uses no raw hex colour outside globals.css", () => {
    expect(offenders(HEX, (path) => HEX_ALLOWED.has(path))).toEqual([]);
  });

  it("uses no Tailwind palette colour (zinc-*, red-*, teal-*…)", () => {
    expect(offenders(PALETTE)).toEqual([]);
  });

  it("uses no legacy token class (bg-surface, text-muted, border-border, text-danger…)", () => {
    expect(offenders(LEGACY_TOKEN, legacyPending)).toEqual([]);
  });

  it("uses no font-serif: Gabarito titles, Figtree text, Newsreader through font-voice", () => {
    expect(offenders(FONT_SERIF, legacyPending)).toEqual([]);
  });
});
